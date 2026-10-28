const { Op } = require('sequelize');
const { createHash } = require('crypto');
const fs = require('fs');
const path = require('path');

const models = require('../models');
const config = require('../config');
const logger = require('../lib/logger');
const notificationService = require('./notificationService');
const flagValidator = require('./flagValidator');
const { incrWithTTL, cacheDelPattern } = require('../lib/redis');
const scoreboardService = require('./scoreboardService');
const { getSequelize } = require('../config/database');

const {
    NotFoundError,
    NotTeamMemberError,
    ChallengeLockedError,
    ChallengeCompositionLockedError,
    ChallengeNotStartedError,
    FlagIncorrectError,
    AttemptsExhaustedError,
    RateLimitedError,
    HintLockedError,
    HintAlreadyUnlockedError,
} = require('../lib/errors');

async function getChallengeStatus(challenge, teamId) {
    if (!teamId) {
        const prereqs = challenge.prerequisites_json;
        if (!prereqs || !prereqs.challengeIds?.length) return 'unlocked';
        return 'locked';
    }

    const solved = await models.Submission.findOne({
        where: { challenge_id: challenge.id, team_id: teamId, is_correct: true },
    });
    if (solved) return 'solved';

    const started = await models.ChallengeStart.findOne({
        where: { challenge_id: challenge.id, team_id: teamId },
    });
    if (started) return 'in_progress';

    const prereqs = challenge.prerequisites_json;
    if (prereqs && prereqs.challengeIds?.length) {
        const solvedChallenges = await models.Submission.findAll({
            where: { team_id: teamId, is_correct: true, challenge_id: { [Op.in]: prereqs.challengeIds } },
            attributes: ['challenge_id'],
            raw: true,
        });
        const solvedIds = new Set(solvedChallenges.map(s => s.challenge_id));
        const satisfied = prereqs.type === 'AND'
            ? prereqs.challengeIds.every(id => solvedIds.has(id))
            : prereqs.challengeIds.some(id => solvedIds.has(id));
        if (!satisfied) return 'locked';
    }

    return 'unlocked';
}

async function getAttemptsRemaining(challenge, teamId) {
    if (!teamId) return challenge.attempts_allowed;
    const count = await models.Submission.count({ where: { challenge_id: challenge.id, team_id: teamId } });
    return Math.max(0, challenge.attempts_allowed - count);
}

async function getSolvedCount(challengeId) {
    return models.Submission.count({ where: { challenge_id: challengeId, is_correct: true } });
}

async function getHintCounts(challengeId, teamId) {
    const totalHints = await models.ChallengeHint.count({ where: { challenge_id: challengeId } });
    if (!teamId) return { available: totalHints, unlocked: 0 };

    const unlocked = await models.HintUnlock.count({
        include: [{
            model: models.ChallengeHint,
            where: { challenge_id: challengeId },
            attributes: [],
        }],
        where: { team_id: teamId },
    });

    return { available: totalHints, unlocked };
}

async function getTeamScore(teamId, transaction = null) {
    const [rows] = await getSequelize().query(`
        SELECT COALESCE(SUM(points_earned), 0) AS total
        FROM submissions
        WHERE team_id = :teamId
    `, { replacements: { teamId }, transaction });
    return rows[0]?.total || 0;
}

async function getTeamCompositionInfo(challenge, teamId) {
    if (!teamId) return null;
    const constraints = challenge.team_constraints_json;
    if (!constraints) return null;

    const memberCount = await models.TeamMember.count({ where: { team_id: teamId } });
    const start = await models.ChallengeStart.findOne({ where: { challenge_id: challenge.id, team_id: teamId } });

    const minPlayers = constraints.minPlayersPerTeam || 1;
    const maxPlayers = constraints.maxPlayersPerTeam || null;
    const status = await getChallengeStatus(challenge, teamId);

    const canStart = !start
        && status !== 'locked'
        && memberCount >= minPlayers
        && (!constraints.teamRequired || memberCount >= 2)
        && (maxPlayers === null || memberCount <= maxPlayers);

    return {
        teamRequired: constraints.teamRequired || false,
        minPlayersPerTeam: minPlayers,
        maxPlayersPerTeam: maxPlayers,
        currentMembersCount: memberCount,
        allowLateJoin: constraints.allowLateJoin !== false,
        compositionLocked: start?.composition_locked || false,
        canMyTeamStart: canStart,
        canMyTeamAcceptNewMembers: !start?.composition_locked,
    };
}

async function listChallenges(userId, teamId) {
    const challenges = await models.Challenge.findAll({
        where: { status: 'published' },
        order: [['order_index', 'ASC'], ['calculated_level', 'ASC']],
    });

    const result = [];
    for (const c of challenges) {
        const status = await getChallengeStatus(c, teamId);
        const attemptsRemaining = await getAttemptsRemaining(c, teamId);
        const solvedCount = await getSolvedCount(c.id);
        const { available, unlocked } = await getHintCounts(c.id, teamId);
        const attachmentsCount = await models.ChallengeAttachment.count({ where: { challenge_id: c.id } });
        const compositionInfo = await getTeamCompositionInfo(c, teamId);

        const item = {
            id: c.id,
            title: c.title,
            category: c.category,
            points: c.points,
            calculatedLevel: c.calculated_level,
            status,
            attemptsAllowed: c.attempts_allowed,
            attemptsRemaining,
            rateLimitSeconds: c.rate_limit_seconds,
            solvedByMe: status === 'solved',
            solvedCount,
            hintsAvailableCount: available,
            hintsUnlockedCount: unlocked,
            hasTarget: !!c.target_config_json?.enabled,
            attachmentsCount,
            fileSubmissionRequired: c.file_submission_required,
        };

        if (c.team_constraints_json) item.teamConstraints = c.team_constraints_json;
        if (compositionInfo) item.canMyTeamStart = compositionInfo.canMyTeamStart;
        if (status === 'locked' && c.prerequisites_json) item.prerequisites = c.prerequisites_json;

        result.push(item);
    }
    return result;
}

async function getChallengeDetail(challengeId, userId, teamId) {
    const challenge = await models.Challenge.findByPk(challengeId, {
        include: [
            { model: models.ChallengeHint, as: 'hints', attributes: ['id', 'index_order', 'cost', 'is_free'] },
            { model: models.ChallengeAttachment, as: 'attachments', attributes: ['id', 'file_name', 'mime_type', 'size_bytes'] },
        ],
    });

    if (!challenge || challenge.status !== 'published') throw new NotFoundError('Challenge');

    const status = await getChallengeStatus(challenge, teamId);
    const attemptsRemaining = await getAttemptsRemaining(challenge, teamId);
    const solvedCount = await getSolvedCount(challenge.id);

    if (status === 'locked') {
        return {
            id: challenge.id, title: challenge.title, category: challenge.category,
            points: challenge.points, calculatedLevel: challenge.calculated_level,
            status, attemptsAllowed: challenge.attempts_allowed, attemptsRemaining,
            solvedCount, prerequisites: challenge.prerequisites_json,
            teamConstraints: challenge.team_constraints_json,
        };
    }

    const hints = (challenge.hints || [])
        .sort((a, b) => a.index_order - b.index_order)
        .map(h => ({
            id: h.id, index: h.index_order, isFree: h.is_free, cost: h.cost, isUnlocked: h.is_free,
        }));

    if (teamId) {
        const unlocks = await models.HintUnlock.findAll({ where: { team_id: teamId } });
        const unlockMap = new Map(unlocks.map(u => [u.hint_id, u]));
        for (const h of hints) {
            const unlock = unlockMap.get(h.id);
            if (unlock) { h.isUnlocked = true; h.unlockedAt = unlock.created_at; }
        }
    }

    const start = await models.ChallengeStart.findOne({ where: { challenge_id: challenge.id, team_id: teamId } });
    const compositionInfo = await getTeamCompositionInfo(challenge, teamId);

    const response = {
        id: challenge.id, title: challenge.title, category: challenge.category,
        context: challenge.context, instructions: challenge.instructions,
        points: challenge.points, calculatedLevel: challenge.calculated_level,
        status, attemptsAllowed: challenge.attempts_allowed, attemptsRemaining,
        rateLimitSeconds: challenge.rate_limit_seconds, targetConfig: challenge.target_config_json,
        teamConstraints: challenge.team_constraints_json, hints,
        attachments: (challenge.attachments || []).map(a => ({
            id: a.id, fileName: a.file_name, mimeType: a.mime_type,
            sizeBytes: a.size_bytes, url: `/uploads/challenges/${challenge.id}/attachments/${a.file_name}`,
        })),
        solvedCount, solvedByMe: status === 'solved', fileSubmissionRequired: challenge.file_submission_required,
    };

    if (compositionInfo) {
        response.canMyTeamStart = compositionInfo.canMyTeamStart;
        response.canMyTeamAcceptNewMembers = compositionInfo.canMyTeamAcceptNewMembers;
    }

    if (start) {
        response.compositionLocked = start.composition_locked;
        response.lockedAt = start.locked_at;
    }
    return response;
}

async function submitFlag({ challengeId, userId, teamId, flag, ip, userAgent }) {
    if (!teamId) throw new NotTeamMemberError();
    const challenge = await models.Challenge.findByPk(challengeId);
    if (!challenge || challenge.status !== 'published') throw new NotFoundError('Challenge');

    const status = await getChallengeStatus(challenge, teamId);
    if (status === 'locked') throw new ChallengeLockedError();
    if (status === 'solved') return { success: true, isCorrect: true, message: 'Challenge déjà résolu.', alreadySolved: true };

    const rateKey = `submit:rate:${teamId}:${challengeId}`;
    if (await incrWithTTL(rateKey, challenge.rate_limit_seconds) > 1) throw new RateLimitedError(challenge.rate_limit_seconds);

    const attemptsRemaining = await getAttemptsRemaining(challenge, teamId);
    if (attemptsRemaining <= 0) throw new AttemptsExhaustedError();

    const constraints = challenge.team_constraints_json;
    if (constraints?.lockOnFirstSubmission) {
        const start = await models.ChallengeStart.findOne({ where: { challenge_id: challengeId, team_id: teamId } });
        if (!start) throw new ChallengeNotStartedError();
    }

    const validation = await flagValidator.validateFlag(challenge, flag, teamId);

    const result = await getSequelize().transaction(async (tx) => {
        const isFirstBlood = validation.isValid && !(await models.Submission.findOne({
            where: { challenge_id: challengeId, is_correct: true }, transaction: tx,
        }));

        const pointsEarned = validation.isValid ? challenge.points : 0;
        await models.Submission.create({
            challenge_id: challengeId, team_id: teamId, user_id: userId,
            flag_submitted: flag, is_correct: validation.isValid ? 1 : 0,
            points_earned: pointsEarned, is_first_blood: isFirstBlood ? 1 : 0,
            ip_address: ip, user_agent: userAgent,
        }, { transaction: tx });

        const newTotalScore = await getTeamScore(teamId, tx);

        let unlockedNewLevel = false, nextUnlockedChallengeIds = [];
        if (validation.isValid) {
            const allChallenges = await models.Challenge.findAll({ where: { status: 'published' }, transaction: tx });
            for (const c of allChallenges) {
                if ((await getChallengeStatus(c, teamId)) === 'unlocked' && c.id !== challengeId) {
                    if (c.prerequisites_json?.challengeIds?.includes(challengeId)) {
                        unlockedNewLevel = true;
                        nextUnlockedChallengeIds.push(c.id);
                    }
                }
            }
        }

        return { isFirstBlood, pointsEarned, newTotalScore, unlockedNewLevel, nextUnlockedChallengeIds, attemptsRemaining: attemptsRemaining - 1 };
    });

    await scoreboardService.invalidateCache();
    if (result.isFirstBlood) logger.info(`First blood: team ${teamId} sur challenge ${challengeId}`);
    if (!validation.isValid) throw new FlagIncorrectError(result.attemptsRemaining);

    logger.info(`Flag correct: team ${teamId} sur challenge ${challengeId} (+${result.pointsEarned} pts)`);
    return {
        success: true, isCorrect: true,
        message: result.isFirstBlood ? 'First blood! Flag correct.' : 'Félicitations! Flag correct.',
        pointsEarned: result.pointsEarned, isFirstBlood: result.isFirstBlood,
        newTotalScore: result.newTotalScore, unlockedNewLevel: result.unlockedNewLevel,
        nextUnlockedChallengeIds: result.nextUnlockedChallengeIds,
    };
}

async function uploadSubmission({ challengeId, userId, teamId, file }) {
    if (!teamId) throw new NotTeamMemberError();
    const challenge = await models.Challenge.findByPk(challengeId);
    if (!challenge) throw new NotFoundError('Challenge');
    if (!challenge.file_submission_required) throw new NotFoundError('Ce challenge n\'accepte pas de rendu fichier');

    const existing = await models.ChallengeSubmission.findOne({ where: { challenge_id: challengeId, team_id: teamId } });
    if (existing) {
        const oldPath = path.join(config.paths.root, existing.file_path);
        if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
        await existing.destroy();
    }

    const hash = createHash('sha256').update(file.buffer).digest('hex');
    const uploadDir = path.join(config.uploads.submissionsDir, challengeId, teamId);
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
    const fileName = `${Date.now()}_${file.originalname}`;
    fs.writeFileSync(path.join(uploadDir, fileName), file.buffer);

    const submission = await models.ChallengeSubmission.create({
        challenge_id: challengeId, team_id: teamId, user_id: userId,
        file_name: file.originalname,
        file_path: `/uploads/submissions/${challengeId}/${teamId}/${fileName}`,
        mime_type: file.mimetype, size_bytes: file.size, sha256: hash,
    });

    return { id: submission.id, fileName: submission.file_name, sizeBytes: submission.size_bytes, sha256: submission.sha256, uploadedAt: submission.created_at };
}

async function deleteSubmission({ challengeId, teamId }) {
    if (!teamId) throw new NotTeamMemberError();
    const submission = await models.ChallengeSubmission.findOne({ where: { challenge_id: challengeId, team_id: teamId } });
    if (!submission) throw new NotFoundError('Rendu');

    const fullPath = path.join(config.paths.root, submission.file_path);
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    await submission.destroy();
    return { success: true };
}

async function getSolves(challengeId) {
    const solves = await models.Submission.findAll({
        where: { challenge_id: challengeId, is_correct: true },
        include: [{ model: models.Team, as: 'Team', attributes: ['id', 'name'] }],
        order: [['created_at', 'ASC']],
    });
    return solves.map(s => ({
        teamId: s.team_id, teamName: s.Team?.name, solvedAt: s.created_at, isFirstBlood: s.is_first_blood,
    }));
}

async function startChallenge({ challengeId, userId, teamId }) {
    if (!teamId) throw new NotTeamMemberError();
    const challenge = await models.Challenge.findByPk(challengeId);
    if (!challenge) throw new NotFoundError('Challenge');

    const status = await getChallengeStatus(challenge, teamId);
    if (status === 'locked') throw new ChallengeLockedError();
    if (status === 'solved') return { alreadySolved: true };

    const existing = await models.ChallengeStart.findOne({ where: { challenge_id: challengeId, team_id: teamId } });
    if (existing) return { alreadyStarted: true, lockedAt: existing.locked_at };

    const constraints = challenge.team_constraints_json || {};
    const members = await models.TeamMember.findAll({ where: { team_id: teamId } });
    if (constraints.teamRequired && members.length < 2) throw new ChallengeCompositionLockedError();
    if (constraints.minPlayersPerTeam && members.length < constraints.minPlayersPerTeam) throw new ChallengeCompositionLockedError();
    if (constraints.maxPlayersPerTeam && members.length > constraints.maxPlayersPerTeam) throw new ChallengeCompositionLockedError();

    const membersWithUsers = await models.TeamMember.findAll({
        where: { team_id: teamId },
        include: [{ model: models.User, attributes: ['id', 'username'] }],
    });

    const snapshot = { members: membersWithUsers.map(m => ({ id: m.User.id, username: m.User.username, role: m.role })) };
    const start = await models.ChallengeStart.create({
        challenge_id: challengeId, team_id: teamId, started_by: userId,
        team_snapshot_json: snapshot, composition_locked: constraints.allowLateJoin === false,
    });

    return { id: challenge.id, status: 'in_progress', teamCompositionLocked: start.composition_locked, lockedAt: start.locked_at, teamSnapshot: snapshot };
}

async function getTeamStatus(challengeId, teamId) {
    if (!teamId) throw new NotTeamMemberError();
    const challenge = await models.Challenge.findByPk(challengeId);
    if (!challenge) throw new NotFoundError('Challenge');

    const constraints = challenge.team_constraints_json || {};
    const members = await models.TeamMember.findAll({
        where: { team_id: teamId },
        include: [{ model: models.User, attributes: ['id', 'username'] }],
    });
    const start = await models.ChallengeStart.findOne({ where: { challenge_id: challengeId, team_id: teamId } });
    const pendingRequests = await models.JoinRequest.count({ where: { team_id: teamId, status: 'pending' } });
    const status = await getChallengeStatus(challenge, teamId);

    return {
        challengeId, teamId,
        teamRequired: constraints.teamRequired || false,
        minPlayersPerTeam: constraints.minPlayersPerTeam || 1,
        maxPlayersPerTeam: constraints.maxPlayersPerTeam || null,
        currentMembersCount: members.length,
        allowLateJoin: constraints.allowLateJoin !== false,
        compositionLocked: start?.composition_locked || false,
        lockedAt: start?.locked_at || null,
        canStart: !start && status !== 'locked',
        canAcceptNewMembers: !start?.composition_locked,
        pendingJoinRequestsCount: pendingRequests,
        members: members.map(m => ({ id: m.User.id, username: m.User.username, role: m.role })),
    };
}

async function getTerminalConfig(teamId) {
    if (!teamId) throw new NotTeamMemberError();
    const team = await models.Team.findByPk(teamId);
    if (!team) throw new NotFoundError('Équipe');

    if (team.binome_number === null || team.binome_number === undefined) {
        throw new Error(`Équipe ${teamId} sans binome_number configuré. Contactez un administrateur.`);
    }

    const binomeNum = String(team.binome_number).padStart(2, '0');
    const token = 'ws-otp-' + require('crypto').randomBytes(8).toString('hex');

    const { getRedisClient } = require('../config/redis');
    await getRedisClient().setEx(
        `ws:token:${token}`,
        300,
        JSON.stringify({ teamId, binomeNumber: team.binome_number, userId: team.captain_id, createdAt: new Date().toISOString() })
    );

    return {
        success: true,
        teamId,
        binomeNumber: team.binome_number,
        wsUrl: `wss://term-${binomeNum}.ctf.local/ws`,
        token,
        expiresIn: 300,
    };
}

async function getHints(challengeId, teamId) {
    const hints = await models.ChallengeHint.findAll({ where: { challenge_id: challengeId }, order: [['index_order', 'ASC']] });
    const unlocks = teamId ? await models.HintUnlock.findAll({ where: { team_id: teamId } }) : [];
    const unlockMap = new Map(unlocks.map(u => [u.hint_id, u]));

    return hints.map(h => {
        const unlock = unlockMap.get(h.id);
        return { id: h.id, index: h.index_order, isFree: h.is_free, cost: h.cost, isUnlocked: h.is_free || !!unlock, unlockedAt: unlock?.created_at || null };
    });
}

async function getHintDetail(challengeId, hintId, teamId) {
    const hint = await models.ChallengeHint.findOne({ where: { id: hintId, challenge_id: challengeId } });
    if (!hint) throw new NotFoundError('Indice');

    if (hint.is_free) {
        return { id: hint.id, index: hint.index_order, isFree: true, cost: 0, isUnlocked: true, text: hint.text, unlockedAt: new Date().toISOString() };
    }

    const unlock = await models.HintUnlock.findOne({ where: { hint_id: hintId, team_id: teamId } });
    if (!unlock) throw new HintLockedError();

    return { id: hint.id, index: hint.index_order, isFree: false, cost: hint.cost, isUnlocked: true, text: hint.text, unlockedAt: unlock.created_at };
}

async function unlockHint({ challengeId, hintId, teamId, userId }) {
    if (!teamId) throw new NotTeamMemberError();
    const hint = await models.ChallengeHint.findOne({ where: { id: hintId, challenge_id: challengeId } });
    if (!hint) throw new NotFoundError('Indice');

    if (hint.is_free) {
        return { hint: { id: hint.id, index: hint.index_order, text: hint.text, cost: 0, isUnlocked: true }, deductedPoints: 0, newTotalScore: await getTeamScore(teamId) };
    }

    const existing = await models.HintUnlock.findOne({ where: { hint_id: hintId, team_id: teamId } });
    if (existing) throw new HintAlreadyUnlockedError();

    const result = await getSequelize().transaction(async (tx) => {
        await models.Submission.create({
            challenge_id: challengeId, team_id: teamId, user_id: userId,
            flag_submitted: `__HINT_UNLOCK__:${hintId}`, is_correct: 0, points_earned: -hint.cost, is_first_blood: 0,
        }, { transaction: tx });

        await models.HintUnlock.create({ hint_id: hintId, team_id: teamId, user_id: userId, points_deducted: hint.cost }, { transaction: tx });
        return { hint: { id: hint.id, index: hint.index_order, text: hint.text, cost: hint.cost, isUnlocked: true }, deductedPoints: hint.cost, newTotalScore: await getTeamScore(teamId, tx) };
    });

    await cacheDelPattern('scoreboard:*');
    await notificationService.create({ userId, type: 'HINT_UNLOCKED', title: 'Indice débloqué', message: `Indice débloqué (-${hint.cost} points).`, severity: 'info', payload: { challengeId, hintId } });
    return result;
}

module.exports = {
    listChallenges, getChallengeDetail, submitFlag, uploadSubmission, deleteSubmission,
    getSolves, startChallenge, getTeamStatus, getTerminalConfig, getHints, getHintDetail, unlockHint,
    getChallengeStatus, getAttemptsRemaining,
};