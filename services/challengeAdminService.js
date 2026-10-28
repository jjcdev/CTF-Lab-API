const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const AdmZip = require('adm-zip');
const { Op } = require('sequelize');

const models = require('../models');
const config = require('../config');
const logger = require('../lib/logger');
const { generateId, PREFIXES } = require('../lib/ids');
const scoreboardService = require('./scoreboardService');
const { getSequelize } = require('../config/database');
const { NotFoundError } = require('../lib/errors');

async function listChallenges() {
    const challenges = await models.Challenge.findAll({ order: [['order_index', 'ASC'], ['calculated_level', 'ASC']] });

    const result = [];
    for (const c of challenges) {
        const solvedCount = await models.Submission.count({ where: { challenge_id: c.id, is_correct: true } });
        const hintsCount = await models.ChallengeHint.count({ where: { challenge_id: c.id } });
        const attachmentsCount = await models.ChallengeAttachment.count({ where: { challenge_id: c.id } });
        const osintCfg = await models.OsintConfig.findOne({ where: { challenge_id: c.id } });

        result.push({
            id: c.id,
            title: c.title,
            category: c.category,
            points: c.points,
            calculatedLevel: c.calculated_level,
            status: c.status,
            order: c.order_index,
            solvedCount,
            hintsCount,
            attachmentsCount,
            teamConstraints: c.team_constraints_json,
            prerequisites: c.prerequisites_json,
            osintMode: osintCfg?.mode || null,
            createdAt: c.created_at,
            publishedAt: c.published_at,
        });
    }
    return result;
}

async function getChallengeDetail(challengeId) {
    const c = await models.Challenge.findByPk(challengeId, {
        include: [
            { model: models.ChallengeHint, as: 'hints' },
            { model: models.ChallengeAttachment, as: 'attachments' },
            { model: models.OsintConfig, as: 'osintConfig' },
        ],
    });
    if (!c) throw new NotFoundError('Challenge');

    return {
        id: c.id,
        title: c.title,
        category: c.category,
        context: c.context,
        instructions: c.instructions,
        points: c.points,
        attemptsAllowed: c.attempts_allowed,
        rateLimitSeconds: c.rate_limit_seconds,
        teamConstraints: c.team_constraints_json,
        targetConfig: c.target_config_json,
        hints: c.hints || [],
        flagConfig: c.flag_config_json,
        prerequisites: c.prerequisites_json,
        attachments: c.attachments || [],
        status: c.status,
        order: c.order_index,
        osintConfig: c.osintConfig,
        fileSubmissionRequired: c.file_submission_required,
    };
}

async function createChallenge({ data, webArchive, attachments = [] }) {
    const challengeId = generateId(PREFIXES.CHALLENGE);
    const maxOrder = (await models.Challenge.max('order_index')) || 0;
    const finalTitle = data.title?.trim() ? data.title : `Challenge ${challengeId.substring(0, 8)}`;

    await getSequelize().transaction(async (tx) => {
        await models.Challenge.create({
            id: challengeId,
            title: finalTitle,
            category: data.category || 'misc',
            context: data.context,
            instructions: data.instructions,
            points: data.points || 100,
            calculated_level: data.calculatedLevel || 1,
            status: data.status || 'draft',
            order_index: maxOrder + 1,
            attempts_allowed: data.attemptsAllowed || 10,
            rate_limit_seconds: data.rateLimitSeconds || 15,
            file_submission_required: data.fileSubmissionRequired || false,
            target_config_json: data.targetConfig,
            flag_config_json: data.flagConfig || { type: 'static', value: 'CTF{default}' },
            team_constraints_json: data.teamConstraints,
            prerequisites_json: data.prerequisites,
            published_at: data.status === 'published' ? new Date() : null,
        }, { transaction: tx });

        if (Array.isArray(data.hints)) {
            for (let i = 0; i < data.hints.length; i++) {
                await models.ChallengeHint.create({
                    id: generateId(PREFIXES.HINT),
                    challenge_id: challengeId,
                    index_order: i + 1,
                    text: data.hints[i].text,
                    cost: data.hints[i].cost || 0,
                    is_free: data.hints[i].isFree || false,
                }, { transaction: tx });
            }
        }

        if (webArchive) {
            const targetDir = path.join(config.uploads.challengesDir, challengeId, 'target');
            fs.mkdirSync(targetDir, { recursive: true });
            new AdmZip(webArchive.buffer).extractAllTo(targetDir, true);
        }

        for (const file of attachments) {
            const attachDir = path.join(config.uploads.challengesDir, challengeId, 'attachments');
            fs.mkdirSync(attachDir, { recursive: true });
            const sha256 = createHash('sha256').update(file.buffer).digest('hex');
            const fileName = `${Date.now()}_${file.originalname}`;
            fs.writeFileSync(path.join(attachDir, fileName), file.buffer);
            await models.ChallengeAttachment.create({
                id: generateId(PREFIXES.ATTACHMENT),
                challenge_id: challengeId,
                file_name: file.originalname,
                file_path: `/uploads/challenges/${challengeId}/attachments/${fileName}`,
                mime_type: file.mimetype,
                size_bytes: file.size,
                sha256,
            }, { transaction: tx });
        }
    });

    logger.audit(`Challenge créé: ${challengeId} (${finalTitle})`);
    return { id: challengeId, title: finalTitle, status: data.status || 'draft' };
}

async function updateChallenge(challengeId, data) {
    const c = await models.Challenge.findByPk(challengeId);
    if (!c) throw new NotFoundError('Challenge');

    const updates = {};
    if (data.title !== undefined) updates.title = data.title || `Challenge ${challengeId.substring(0, 8)}`;
    if (data.points !== undefined) updates.points = data.points;
    if (data.status !== undefined) {
        updates.status = data.status;
        if (data.status === 'published' && !c.published_at) updates.published_at = new Date();
    }
    if (data.category !== undefined) updates.category = data.category;
    if (data.context !== undefined) updates.context = data.context;
    if (data.instructions !== undefined) updates.instructions = data.instructions;

    await c.update(updates);
    await scoreboardService.invalidateCache();
    return { id: c.id, title: c.title, status: c.status };
}

async function duplicateChallenge(challengeId) {
    const original = await models.Challenge.findByPk(challengeId);
    if (!original) throw new NotFoundError('Challenge');

    const newId = generateId(PREFIXES.CHALLENGE);
    const maxOrder = (await models.Challenge.max('order_index')) || 0;
    const data = original.get({ plain: true });
    delete data.id;
    delete data.created_at;
    delete data.updated_at;

    await models.Challenge.create({
        ...data,
        id: newId,
        title: `${original.title} (copie)`,
        status: 'draft',
        published_at: null,
        order_index: maxOrder + 1,
    });

    return { id: newId };
}

async function publishChallenge(challengeId) {
    const c = await models.Challenge.findByPk(challengeId);
    if (!c) throw new NotFoundError('Challenge');
    await c.update({ status: 'published', published_at: c.published_at || new Date() });
    await scoreboardService.invalidateCache();
    return { id: c.id, status: 'published' };
}

async function unpublishChallenge(challengeId) {
    const c = await models.Challenge.findByPk(challengeId);
    if (!c) throw new NotFoundError('Challenge');
    await c.update({ status: 'unpublished' });
    await scoreboardService.invalidateCache();
    return { id: c.id, status: 'unpublished' };
}

async function deleteChallenge(challengeId) {
    const c = await models.Challenge.findByPk(challengeId);
    if (!c) throw new NotFoundError('Challenge');

    const dir = path.join(config.uploads.challengesDir, challengeId);
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });

    await getSequelize().transaction(async (tx) => {
        const hintIds = (await models.ChallengeHint.findAll({ where: { challenge_id: challengeId }, attributes: ['id'], transaction: tx })).map(h => h.id);
        if (hintIds.length > 0) {
            await models.HintUnlock.destroy({ where: { hint_id: { [Op.in]: hintIds } }, transaction: tx });
        }
        await models.Submission.destroy({ where: { challenge_id: challengeId }, transaction: tx });
        await models.ChallengeStart.destroy({ where: { challenge_id: challengeId }, transaction: tx });
        await models.ChallengeSubmission.destroy({ where: { challenge_id: challengeId }, transaction: tx });
        await models.ChallengeHint.destroy({ where: { challenge_id: challengeId }, transaction: tx });
        await models.ChallengeAttachment.destroy({ where: { challenge_id: challengeId }, transaction: tx });
        await models.DynamicFlag.destroy({ where: { challenge_id: challengeId }, transaction: tx });
        await models.FlagAccessToken.destroy({ where: { challenge_id: challengeId }, transaction: tx });
        await models.OsintQuestion.destroy({ where: { challenge_id: challengeId }, transaction: tx });
        await models.OsintProofSubmission.destroy({ where: { challenge_id: challengeId }, transaction: tx });
        await models.OsintConfig.destroy({ where: { challenge_id: challengeId }, transaction: tx });
        await c.destroy({ transaction: tx });
    });

    await scoreboardService.invalidateCache();
    return { success: true };
}

async function reorderChallenges(order) {
    await getSequelize().transaction(async (tx) => {
        for (const item of order) {
            await models.Challenge.update(
                { order_index: item.order },
                { where: { id: item.id }, transaction: tx }
            );
        }
    });
    return { success: true };
}

async function forceUnlock(challengeId, teamId, adminUserId) {
    await models.Submission.create({
        challenge_id: challengeId,
        team_id: teamId,
        user_id: adminUserId,
        flag_submitted: '__ADMIN_FORCE_UNLOCK__',
        is_correct: true,
        points_earned: 0,
        is_first_blood: false,
    });
    await scoreboardService.invalidateCache();
    return { success: true };
}

async function resetSolves(challengeId) {
    await getSequelize().transaction(async (tx) => {
        await models.Submission.destroy({ where: { challenge_id: challengeId }, transaction: tx });
        await models.ChallengeStart.destroy({ where: { challenge_id: challengeId }, transaction: tx });
    });
    await scoreboardService.invalidateCache();
    return { success: true };
}

async function previewChallenge(challengeId) {
    const indexPath = path.join(config.uploads.challengesDir, challengeId, 'target', 'index.html');
    if (!fs.existsSync(indexPath)) {
        return { html: '<html><body><h1>Pas de cible web disponible</h1></body></html>' };
    }
    return { html: fs.readFileSync(indexPath, 'utf-8') };
}

module.exports = {
    listChallenges, getChallengeDetail, createChallenge, updateChallenge,
    duplicateChallenge, publishChallenge, unpublishChallenge, deleteChallenge,
    reorderChallenges, forceUnlock, resetSolves, previewChallenge,
};