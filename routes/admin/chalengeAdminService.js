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
const { cacheDelPattern } = require('../lib/redis');
const { NotFoundError } = require('../lib/errors');

// ============================================
// LISTE ADMIN (avec stats)
// ============================================
async function listChallenges() {
    const challenges = await models.Challenge.findAll({
        order: [['order_index', 'ASC'], ['calculated_level', 'ASC']],
    });

    const result = [];
    for (const c of challenges) {
        const solvedCount = await models.Submission.count({
            where: { challenge_id: c.id, is_correct: true },
        });
        const hintsCount = await models.ChallengeHint.count({
            where: { challenge_id: c.id },
        });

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
            teamConstraints: c.team_constraints_json,
            prerequisites: c.prerequisites_json,
        });
    }

    return result;
}

// ============================================
// DÉTAIL ADMIN (complet)
// ============================================
async function getChallengeDetail(challengeId) {
    const challenge = await models.Challenge.findByPk(challengeId, {
        include: [
            { model: models.ChallengeHint, as: 'hints' },
            { model: models.ChallengeAttachment, as: 'attachments' },
        ],
        order: [[{ model: models.ChallengeHint, as: 'hints' }, 'index_order', 'ASC']],
    });

    if (!challenge) throw new NotFoundError('Challenge');

    const constraints = challenge.team_constraints_json || {};
    const globalMax = parseInt((await models.Setting.findByPk('max_members_per_team'))?.value || '4', 10);

    return {
        id: challenge.id,
        title: challenge.title,
        category: challenge.category,
        context: challenge.context,
        instructions: challenge.instructions,
        points: challenge.points,
        attemptsAllowed: challenge.attempts_allowed,
        rateLimitSeconds: challenge.rate_limit_seconds,
        teamConstraints: {
            ...constraints,
            effectiveMaxPlayers: constraints.maxPlayersPerTeam || globalMax,
        },
        targetConfig: challenge.target_config_json,
        hints: (challenge.hints || []).map(h => ({
            id: h.id,
            text: h.text,
            isFree: h.is_free,
            cost: h.cost,
            index: h.index_order,
        })),
        flagConfig: challenge.flag_config_json,
        prerequisites: challenge.prerequisites_json,
        attachments: (challenge.attachments || []).map(a => ({
            id: a.id,
            fileName: a.file_name,
            mimeType: a.mime_type,
            sizeBytes: a.size_bytes,
            url: `/uploads/challenges/${challenge.id}/${a.file_name}`,
        })),
        status: challenge.status,
        order: challenge.order_index,
    };
}

// ============================================
// CRÉATION (multipart : data JSON + webArchive ZIP + attachments)
// ============================================
async function createChallenge({ data, webArchive, attachments = [] }) {
    const challengeId = generateId(PREFIXES.CHALLENGE);

    // Déterminer l'ordre
    const maxOrder = await models.Challenge.max('order_index') || 0;

    const challenge = await models.sequelize.transaction(async (tx) => {
        // 1. Créer le challenge
        const newChallenge = await models.Challenge.create({
            id: challengeId,
            title: data.title,
            category: data.category,
            context: data.context || null,
            instructions: data.instructions || null,
            points: data.points || 100,
            calculated_level: data.calculatedLevel || 1,
            status: data.status || 'draft',
            order_index: maxOrder + 1,
            attempts_allowed: data.attemptsAllowed || 10,
            rate_limit_seconds: data.rateLimitSeconds || 15,
            file_submission_required: data.fileSubmissionRequired || false,
            target_config_json: data.targetConfig || null,
            flag_config_json: data.flagConfig,
            team_constraints_json: data.teamConstraints || null,
            prerequisites_json: data.prerequisites || null,
            published_at: data.status === 'published' ? new Date() : null,
        }, { transaction: tx });

        // 2. Créer les hints
        if (Array.isArray(data.hints)) {
            for (let i = 0; i < data.hints.length; i++) {
                const h = data.hints[i];
                await models.ChallengeHint.create({
                    id: generateId(PREFIXES.HINT),
                    challenge_id: challengeId,
                    index_order: i + 1,
                    text: h.text,
                    cost: h.cost || 0,
                    is_free: h.isFree || false,
                }, { transaction: tx });
            }
        }

        // 3. Traiter le webArchive (ZIP de la cible)
        if (webArchive) {
            await processWebArchive(challengeId, webArchive.buffer, tx);
        }

        // 4. Traiter les attachments
        for (const file of attachments) {
            await processAttachment(challengeId, file, tx);
        }

        return newChallenge;
    });

    logger.audit(`Challenge créé: ${challengeId} (${data.title})`);

    return { id: challenge.id, title: challenge.title, status: challenge.status };
}

/**
 * Traite le ZIP de la cible web
 */
async function processWebArchive(challengeId, zipBuffer, tx) {
    const zip = new AdmZip(zipBuffer);
    const targetDir = path.join(config.uploads.dir, 'challenges', challengeId, 'target');
    fs.mkdirSync(targetDir, { recursive: true });

    zip.extractAllTo(targetDir, true);

    // Enregistrer en BDD (optionnel, pour traçabilité)
    const entries = zip.getEntries().filter(e => !e.isDirectory);
    logger.info(`WebArchive extrait: ${entries.length} fichiers pour ${challengeId}`);
}

/**
 * Traite un fichier attachment
 */
async function processAttachment(challengeId, file, tx) {
    const attachDir = path.join(config.uploads.dir, 'challenges', challengeId, 'attachments');
    fs.mkdirSync(attachDir, { recursive: true });

    const sha256 = createHash('sha256').update(file.buffer).digest('hex');
    const fileName = `${Date.now()}_${file.originalname}`;
    const filePath = path.join(attachDir, fileName);
    fs.writeFileSync(filePath, file.buffer);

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

// ============================================
// MISE À JOUR
// ============================================
async function updateChallenge(challengeId, data) {
    const challenge = await models.Challenge.findByPk(challengeId);
    if (!challenge) throw new NotFoundError('Challenge');

    await models.sequelize.transaction(async (tx) => {
        // Mise à jour challenge
        const updates = {};
        if (data.title !== undefined) updates.title = data.title;
        if (data.category !== undefined) updates.category = data.category;
        if (data.context !== undefined) updates.context = data.context;
        if (data.instructions !== undefined) updates.instructions = data.instructions;
        if (data.points !== undefined) updates.points = data.points;
        if (data.calculatedLevel !== undefined) updates.calculated_level = data.calculatedLevel;
        if (data.attemptsAllowed !== undefined) updates.attempts_allowed = data.attemptsAllowed;
        if (data.rateLimitSeconds !== undefined) updates.rate_limit_seconds = data.rateLimitSeconds;
        if (data.fileSubmissionRequired !== undefined) updates.file_submission_required = data.fileSubmissionRequired;
        if (data.targetConfig !== undefined) updates.target_config_json = data.targetConfig;
        if (data.flagConfig !== undefined) updates.flag_config_json = data.flagConfig;
        if (data.teamConstraints !== undefined) updates.team_constraints_json = data.teamConstraints;
        if (data.prerequisites !== undefined) updates.prerequisites_json = data.prerequisites;
        if (data.status !== undefined) {
            updates.status = data.status;
            if (data.status === 'published' && !challenge.published_at) {
                updates.published_at = new Date();
            }
        }

        await challenge.update(updates, { transaction: tx });

        // Mise à jour hints (remplacement complet)
        if (Array.isArray(data.hints)) {
            await models.ChallengeHint.destroy({
                where: { challenge_id: challengeId },
                transaction: tx,
            });

            for (let i = 0; i < data.hints.length; i++) {
                const h = data.hints[i];
                await models.ChallengeHint.create({
                    id: generateId(PREFIXES.HINT),
                    challenge_id: challengeId,
                    index_order: i + 1,
                    text: h.text,
                    cost: h.cost || 0,
                    is_free: h.isFree || false,
                }, { transaction: tx });
            }
        }
    });

    // Invalider cache
    await cacheDelPattern('scoreboard:*');

    logger.audit(`Challenge mis à jour: ${challengeId}`);

    return { id: challenge.id, title: challenge.title };
}

// ============================================
// DUPLICATION
// ============================================
async function duplicateChallenge(challengeId) {
    const original = await models.Challenge.findByPk(challengeId, {
        include: [
            { model: models.ChallengeHint, as: 'hints' },
            { model: models.ChallengeAttachment, as: 'attachments' },
        ],
    });
    if (!original) throw new NotFoundError('Challenge');

    const newId = generateId(PREFIXES.CHALLENGE);
    const maxOrder = await models.Challenge.max('order_index') || 0;

    await models.sequelize.transaction(async (tx) => {
        const newChallenge = await models.Challenge.create({
            id: newId,
            title: `${original.title} (copie)`,
            category: original.category,
            context: original.context,
            instructions: original.instructions,
            points: original.points,
            calculated_level: original.calculated_level,
            status: 'draft',
            order_index: maxOrder + 1,
            attempts_allowed: original.attempts_allowed,
            rate_limit_seconds: original.rate_limit_seconds,
            file_submission_required: original.file_submission_required,
            target_config_json: original.target_config_json,
            flag_config_json: original.flag_config_json,
            team_constraints_json: original.team_constraints_json,
            prerequisites_json: original.prerequisites_json,
        }, { transaction: tx });

        // Dupliquer les hints
        for (const h of original.hints || []) {
            await models.ChallengeHint.create({
                id: generateId(PREFIXES.HINT),
                challenge_id: newId,
                index_order: h.index_order,
                text: h.text,
                cost: h.cost,
                is_free: h.is_free,
            }, { transaction: tx });
        }

        // Copier les fichiers attachments
        const attachDir = path.join(config.uploads.dir, 'challenges', challengeId, 'attachments');
        const newAttachDir = path.join(config.uploads.dir, 'challenges', newId, 'attachments');
        if (fs.existsSync(attachDir)) {
            fs.mkdirSync(newAttachDir, { recursive: true });
            for (const att of original.attachments || []) {
                const srcPath = path.join(config.paths.root, att.file_path);
                const fileName = path.basename(att.file_path);
                const dstPath = path.join(newAttachDir, fileName);
                if (fs.existsSync(srcPath)) {
                    fs.copyFileSync(srcPath, dstPath);
                    await models.ChallengeAttachment.create({
                        id: generateId(PREFIXES.ATTACHMENT),
                        challenge_id: newId,
                        file_name: att.file_name,
                        file_path: `/uploads/challenges/${newId}/attachments/${fileName}`,
                        mime_type: att.mime_type,
                        size_bytes: att.size_bytes,
                        sha256: att.sha256,
                    }, { transaction: tx });
                }
            }
        }

        return newChallenge;
    });

    logger.audit(`Challenge dupliqué: ${challengeId} → ${newId}`);

    return { id: newId };
}

// ============================================
// PUBLISH / UNPUBLISH
// ============================================
async function publishChallenge(challengeId) {
    const challenge = await models.Challenge.findByPk(challengeId);
    if (!challenge) throw new NotFoundError('Challenge');

    await challenge.update({
        status: 'published',
        published_at: challenge.published_at || new Date(),
    });

    await cacheDelPattern('scoreboard:*');
    logger.audit(`Challenge publié: ${challengeId}`);

    return { id: challenge.id, status: 'published' };
}

async function unpublishChallenge(challengeId) {
    const challenge = await models.Challenge.findByPk(challengeId);
    if (!challenge) throw new NotFoundError('Challenge');

    await challenge.update({ status: 'unpublished' });
    await cacheDelPattern('scoreboard:*');
    logger.audit(`Challenge dépublié: ${challengeId}`);

    return { id: challenge.id, status: 'unpublished' };
}

// ============================================
// SUPPRESSION
// ============================================
async function deleteChallenge(challengeId) {
    const challenge = await models.Challenge.findByPk(challengeId);
    if (!challenge) throw new NotFoundError('Challenge');

    // Supprimer les fichiers physiques
    const challengeDir = path.join(config.uploads.dir, 'challenges', challengeId);
    if (fs.existsSync(challengeDir)) {
        fs.rmSync(challengeDir, { recursive: true, force: true });
    }

    // Cascade : hints, attachments, submissions, etc.
    await challenge.destroy();

    await cacheDelPattern('scoreboard:*');
    logger.audit(`Challenge supprimé: ${challengeId}`);

    return { success: true };
}

// ============================================
// RÉORDONNEMENT
// ============================================
async function reorderChallenges(order) {
    await models.sequelize.transaction(async (tx) => {
        for (const item of order) {
            await models.Challenge.update(
                { order_index: item.order },
                { where: { id: item.id }, transaction: tx }
            );
        }
    });

    logger.audit(`Challenges réordonnés: ${order.length} items`);

    return { success: true };
}

// ============================================
// FORCE UNLOCK (admin débloque pour une équipe)
// ============================================
async function forceUnlock(challengeId, teamId) {
    const challenge = await models.Challenge.findByPk(challengeId);
    const team = await models.Team.findByPk(teamId);
    if (!challenge) throw new NotFoundError('Challenge');
    if (!team) throw new NotFoundError('Équipe');

    // Créer une soumission "unlock" factice pour bypass les prerequisites
    await models.Submission.create({
        challenge_id: challengeId,
        team_id: teamId,
        user_id: team.captain_id,
        flag_submitted: '__ADMIN_FORCE_UNLOCK__',
        is_correct: 1,
        points_earned: 0,
        is_first_blood: 0,
    });

    await cacheDelPattern('scoreboard:*');
    logger.audit(`Force unlock: challenge ${challengeId} pour team ${teamId}`);

    return { success: true };
}

// ============================================
// RESET SOLVES
// ============================================
async function resetSolves(challengeId) {
    const challenge = await models.Challenge.findByPk(challengeId);
    if (!challenge) throw new NotFoundError('Challenge');

    await models.sequelize.transaction(async (tx) => {
        await models.Submission.destroy({
            where: { challenge_id: challengeId },
            transaction: tx,
        });
        await models.ChallengeStart.destroy({
            where: { challenge_id: challengeId },
            transaction: tx,
        });
        await models.HintUnlock.destroy({
            where: {
                hint_id: {
                    [Op.in]: models.sequelize.literal(
                        `(SELECT id FROM challenge_hints WHERE challenge_id = '${challengeId}')`
                    ),
                },
            },
            transaction: tx,
        });
    });

    await cacheDelPattern('scoreboard:*');
    logger.audit(`Solves réinitialisés: challenge ${challengeId}`);

    return { success: true };
}

// ============================================
// PREVIEW (HTML de la cible web)
// ============================================
async function previewChallenge(challengeId) {
    const challenge = await models.Challenge.findByPk(challengeId);
    if (!challenge) throw new NotFoundError('Challenge');

    const targetDir = path.join(config.uploads.dir, 'challenges', challengeId, 'target');
    const indexPath = path.join(targetDir, 'index.html');

    if (!fs.existsSync(indexPath)) {
        return {
            html: '<html><body><h1>Pas de cible web disponible</h1></body></html>',
        };
    }

    return { html: fs.readFileSync(indexPath, 'utf-8') };
}

module.exports = {
    listChallenges,
    getChallengeDetail,
    createChallenge,
    updateChallenge,
    duplicateChallenge,
    publishChallenge,
    unpublishChallenge,
    deleteChallenge,
    reorderChallenges,
    forceUnlock,
    resetSolves,
    previewChallenge,
};