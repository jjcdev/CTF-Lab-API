const { Op } = require('sequelize');
const { createHash } = require('crypto');
const fs = require('fs');
const path = require('path');

const models = require('../models');
const config = require('../config');
const logger = require('../lib/logger');
const notificationService = require('./notificationService');
const flagValidator = require('./flagValidator');
const { incrWithTTL, cacheDel, cacheDelPattern } = require('../lib/redis');
const scoreboardService = require('./scoreboardService');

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

// ============================================
// HELPERS
// ============================================

/**
 * Détermine le statut d'un challenge pour une équipe
 */
async function getChallengeStatus(challenge, teamId) {
    if (!teamId) {
        // Pas d'équipe : locked si prerequisites, sinon unlocked
        const prereqs = challenge.prerequisites_json;
        if (!prereqs || !prereqs.challengeIds?.length) {
            return 'unlocked';
        }
        return 'locked';
    }

    // Déjà résolu ?
    const solved = await models.Submission.findOne({
        where: {
            challenge_id: challenge.id,
            team_id: teamId,
            is_correct: true,
        },
    });
    if (solved) return 'solved';

    // En cours ?
    const started = await models.ChallengeStart.findOne({
        where: { challenge_id: challenge.id, team_id: teamId },
    });
    if (started) return 'in_progress';

    // Prerequisites ?
    const prereqs = challenge.prerequisites_json;
    if (prereqs && prereqs.challengeIds?.length) {
        const solvedChallenges = await models.Submission.findAll({
            where: {
                team_id: teamId,
                is_correct: true,
                challenge_id: { [Op.in]: prereqs.challengeIds },
            },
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

/**
 * Compte les tentatives restantes
 */
async function getAttemptsRemaining(challenge, teamId) {
    if (!teamId) return challenge.attempts_allowed;

    const count = await models.Submission.count({
        where: {
            challenge_id: challenge.id,
            team_id: teamId,
        },
    });

    return Math.max(0, challenge.attempts_allowed - count);
}

/**
 * Compte les résolutions d'un challenge
 */
async function getSolvedCount(challengeId) {
    return models.Submission.count({
        where: { challenge_id: challengeId, is_correct: true },
    });
}

/**
 * Compte les indices disponibles/débloqués
 */
async function getHintCounts(challengeId, teamId) {
    const totalHints = await models.ChallengeHint.count({
        where: { challenge_id: challengeId },
    });

    if (!teamId) {
        return { available: totalHints, unlocked: 0 };
    }

    const unlocked = await models.HintUnlock.count({
        where: {
            hint_id: {
                [Op.in]: models.sequelize.literal(`(SELECT id FROM challenge_hints WHERE challenge_id = '${challengeId}')`),
            },
            team_id: teamId,
        },
    });

    return { available: totalHints, unlocked };
}

// ============================================
// GET /challenges — Liste (masquage conditionnel)
// ============================================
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

        const solvedByMe = status === 'solved';
        const attachmentsCount = await models.ChallengeAttachment.count({
            where: { challenge_id: c.id },
        });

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
            solvedByMe,
            solvedCount,
            hintsAvailableCount: available,
            hintsUnlockedCount: unlocked,
            hasTarget: !!c.target_config_json?.enabled,
            attachmentsCount,
            fileSubmissionRequired: c.file_submission_required,
        };

        // teamConstraints toujours visible (info publique sur le challenge)
        if (c.team_constraints_json) {
            item.teamConstraints = c.team_constraints_json;
        }

        // Prerequisites visibles uniquement si locked
        if (status === 'locked' && c.prerequisites_json) {
            item.prerequisites = c.prerequisites_json;
        }

        result.push(item);
    }

    return result;
}

// ============================================
// GET /challenges/:id — Détail (masquage conditionnel)
// ============================================
async function getChallengeDetail(challengeId, userId, teamId) {
    const challenge = await models.Challenge.findByPk(challengeId, {
        include: [
            { model: models.ChallengeHint, as: 'hints', attributes: ['id', 'index_order', 'cost', 'is_free'] },
            { model: models.ChallengeAttachment, as: 'attachments', attributes: ['id', 'file_name', 'mime_type', 'size_bytes'] },
        ],
        order: [[{ model: models.ChallengeHint, as: 'hints' }, 'index_order', 'ASC']],
    });

    if (!challenge || challenge.status !== 'published') {
        throw new NotFoundError('Challenge');
    }

    const status = await getChallengeStatus(challenge, teamId);
    const attemptsRemaining = await getAttemptsRemaining(challenge, teamId);
    const solvedCount = await getSolvedCount(challenge.id);

    // 🔒 Si locked : masquer context, instructions, targetConfig, flagConfig, texte hints
    if (status === 'locked') {
        return {
            id: challenge.id,
            title: challenge.title,
            category: challenge.category,
            points: challenge.points,
            calculatedLevel: challenge.calculated_level,
            status,
            attemptsAllowed: challenge.attempts_allowed,
            attemptsRemaining,
            solvedCount,
            prerequisites: challenge.prerequisites_json,
            teamConstraints: challenge.team_constraints_json,
        };
    }

    // Unlocked / in_progress / solved : contenu complet
    const hints = (challenge.hints || []).map(h => {
        const base = {
            id: h.id,
            index: h.index_order,
            isFree: h.is_free,
            cost: h.cost,
            isUnlocked: h.is_free, // par défaut, les gratuits sont débloqués
        };
        return base;
    });

    // Vérifier les indices débloqués pour cette équipe
    if (teamId) {
        const unlocks = await models.HintUnlock.findAll({
            where: { team_id: teamId },
        });
        const unlockMap = new Map(unlocks.map(u => [u.hint_id, u]));

        for (const h of hints) {
            const unlock = unlockMap.get(h.id);
            if (unlock) {
                h.isUnlocked = true;
                h.unlockedAt = unlock.created_at;
            }
        }
    }

    const start = await models.ChallengeStart.findOne({
        where: { challenge_id: challenge.id, team_id: teamId },
    });

    const response = {
        id: challenge.id,
        title: challenge.title,
        category: challenge.category,
        context: challenge.context,
        instructions: challenge.instructions,
        points: challenge.points,
        calculatedLevel: challenge.calculated_level,
        status,
        attemptsAllowed: challenge.attempts_allowed,
        attemptsRemaining,
        rateLimitSeconds: challenge.rate_limit_seconds,
        targetConfig: challenge.target_config_json,
        teamConstraints: challenge.team_constraints_json,
        hints,
        attachments: (challenge.attachments || []).map(a => ({
            id: a.id,
            fileName: a.file_name,
            mimeType: a.mime_type,
            sizeBytes: a.size_bytes,
            url: `/uploads/challenges/${challenge.id}/${a.file_name}`,
        })),
        solvedCount,
        solvedByMe: status === 'solved',
        fileSubmissionRequired: challenge.file_submission_required,
    };

    // teamStatus si in_progress
    if (start) {
        response.compositionLocked = start.composition_locked;
        response.lockedAt = start.locked_at;
    }

    return response;
}

// ============================================
// POST /challenges/:id/submit — Soumission de flag
// ============================================
async function submitFlag({ challengeId, userId, teamId, flag, ip, userAgent }) {
    // 1. Vérifications de base
    if (!teamId) throw new NotTeamMemberError();

    const challenge = await models.Challenge.findByPk(challengeId);
    if (!challenge || challenge.status !== 'published') {
        throw new NotFoundError('Challenge');
    }

    const status = await getChallengeStatus(challenge, teamId);
    if (status === 'locked') throw new ChallengeLockedError();
    if (status === 'solved') {
        return {
            success: true,
            isCorrect: true,
            message: 'Challenge déjà résolu par votre équipe.',
            alreadySolved: true,
        };
    }

    // 2. Rate limit par challenge
    const rateKey = `submit:rate:${teamId}:${challengeId}`;
    const rateCount = await incrWithTTL(rateKey, challenge.rate_limit_seconds);
    if (rateCount > 1) {
        throw new RateLimitedError(challenge.rate_limit_seconds);
    }

    // 3. Tentatives épuisées ?
    const attemptsRemaining = await getAttemptsRemaining(challenge, teamId);
    if (attemptsRemaining <= 0) {
        throw new AttemptsExhaustedError();
    }

    // 4. Vérifier si challenge démarré (si requis)
    const constraints = challenge.team_constraints_json;
    if (constraints?.lockOnFirstSubmission) {
        const start = await models.ChallengeStart.findOne({
            where: { challenge_id: challengeId, team_id: teamId },
        });
        if (!start) throw new ChallengeNotStartedError();
    }

    // 5. Valider le flag
    const validation = await flagValidator.validateFlag(challenge, flag, teamId);

    // 6. Transaction : créer la soumission + first blood + points
    const result = await models.sequelize.transaction(async (tx) => {
        const isFirstBlood = validation.isValid && !await models.Submission.findOne({
            where: { challenge_id: challengeId, is_correct: true },
            transaction: tx,
        });

        const pointsEarned = validation.isValid ? challenge.points : 0;

        const submission = await models.Submission.create({
            challenge_id: challengeId,
            team_id: teamId,
            user_id: userId,
            flag_submitted: flag,
            is_correct: validation.isValid ? 1 : 0,
            points_earned: pointsEarned,
            is_first_blood: isFirstBlood ? 1 : 0,
            ip_address: ip,
            user_agent: userAgent,
        }, { transaction: tx });
        
        await scoreboardService.invalidateCache();

        // Calculer le nouveau score total
        const [scoreRows] = await models.sequelize.query(`
            SELECT COALESCE(SUM(points_earned), 0) AS total
            FROM submissions
            WHERE team_id = :teamId AND is_correct = 1
        `, { replacements: { teamId }, transaction: tx });

        const newTotalScore = scoreRows[0]?.total || 0;

        // Si flag correct, déterminer les nouveaux challenges débloqués
        let unlockedNewLevel = false;
        let nextUnlockedChallengeIds = [];

        if (validation.isValid) {
            const allChallenges = await models.Challenge.findAll({
                where: { status: 'published' },
                transaction: tx,
            });

            for (const c of allChallenges) {
                const cStatus = await getChallengeStatus(c, teamId);
                if (cStatus === 'unlocked' && c.id !== challengeId) {
                    // Vérifier si ce challenge vient d'être débloqué par cette soumission
                    const prereqs = c.prerequisites_json;
                    if (prereqs?.challengeIds?.includes(challengeId)) {
                        const newStatus = await getChallengeStatus(c, teamId);
                        if (newStatus === 'unlocked') {
                            nextUnlockedChallengeIds.push(c.id);
                            unlockedNewLevel = true;
                        }
                    }
                }
            }
        }

        return {
            submission,
            isFirstBlood,
            pointsEarned,
            newTotalScore,
            unlockedNewLevel,
            nextUnlockedChallengeIds,
            attemptsRemaining: attemptsRemaining - 1,
        };
    });

    // Invalider le cache scoreboard
    await cacheDelPattern('scoreboard:*');

    // Notifications si first blood
    if (result.isFirstBlood) {
        logger.info(`🩸 First blood: team ${teamId} sur challenge ${challengeId}`);
    }

    if (!validation.isValid) {
        throw new FlagIncorrectError(result.attemptsRemaining);
    }

    logger.info(`Flag correct: team ${teamId} sur challenge ${challengeId} (+${result.pointsEarned} pts)`);

    return {
        success: true,
        isCorrect: true,
        message: result.isFirstBlood
            ? '🩸 First blood! Flag correct.'
            : 'Félicitations! Flag correct.',
        pointsEarned: result.pointsEarned,
        isFirstBlood: result.isFirstBlood,
        newTotalScore: result.newTotalScore,
        unlockedNewLevel: result.unlockedNewLevel,
        nextUnlockedChallengeIds: result.nextUnlockedChallengeIds,
    };
}

// ============================================
// POST /challenges/:id/upload-submission
// ============================================
async function uploadSubmission({ challengeId, userId, teamId, file }) {
    if (!teamId) throw new NotTeamMemberError();

    const challenge = await models.Challenge.findByPk(challengeId);
    if (!challenge) throw new NotFoundError('Challenge');
    if (!challenge.file_submission_required) {
        throw new NotFoundError('Ce challenge n\'accepte pas de rendu fichier');
    }

    // Supprimer l'ancien rendu s'il existe
    const existing = await models.ChallengeSubmission.findOne({
        where: { challenge_id: challengeId, team_id: teamId },
    });
    if (existing) {
        const oldPath = path.join(config.paths.root, existing.file_path);
        if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
        await existing.destroy();
    }

    // Calculer SHA256
    const { createHash } = require('crypto');
    const hash = createHash('sha256').update(file.buffer).digest('hex');

    // Sauvegarder le fichier
    const uploadDir = path.join(config.uploads.submissionsDir, challengeId, teamId);
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
    const fileName = `${Date.now()}_${file.originalname}`;
    const filePath = path.join(uploadDir, fileName);
    fs.writeFileSync(filePath, file.buffer);

    const submission = await models.ChallengeSubmission.create({
        challenge_id: challengeId,
        team_id: teamId,
        user_id: userId,
        file_name: file.originalname,
        file_path: `/uploads/submissions/${challengeId}/${teamId}/${fileName}`,
        mime_type: file.mimetype,
        size_bytes: file.size,
        sha256: hash,
    });

    logger.info(`Upload submission: ${file.originalname} par team ${teamId} sur ${challengeId}`);

    return {
        id: submission.id,
        fileName: submission.file_name,
        sizeBytes: submission.size_bytes,
        sha256: submission.sha256,
        uploadedAt: submission.created_at,
    };
}

// ============================================
// DELETE /challenges/:id/upload-submission
// ============================================
async function deleteSubmission({ challengeId, teamId }) {
    if (!teamId) throw new NotTeamMemberError();

    const submission = await models.ChallengeSubmission.findOne({
        where: { challenge_id: challengeId, team_id: teamId },
    });

    if (!submission) throw new NotFoundError('Rendu');

    const fullPath = path.join(config.paths.root, submission.file_path);
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);

    await submission.destroy();

    logger.info(`Rendu supprimé: team ${teamId} sur ${challengeId}`);

    return { success: true };
}

// ============================================
// GET /challenges/:id/solves
// ============================================
async function getSolves(challengeId) {
    const solves = await models.Submission.findAll({
        where: { challenge_id: challengeId, is_correct: true },
        include: [{
            model: models.Team,
            attributes: ['id', 'name'],
        }],
        order: [['created_at', 'ASC']],
    });

    return solves.map(s => ({
        teamId: s.team_id,
        teamName: s.Team?.name,
        solvedAt: s.created_at,
        isFirstBlood: s.is_first_blood,
    }));
}

// ============================================
// POST /challenges/:id/start
// ============================================
async function startChallenge({ challengeId, userId, teamId }) {
    if (!teamId) throw new NotTeamMemberError();

    const challenge = await models.Challenge.findByPk(challengeId);
    if (!challenge) throw new NotFoundError('Challenge');

    const status = await getChallengeStatus(challenge, teamId);
    if (status === 'locked') throw new ChallengeLockedError();
    if (status === 'solved') {
        return { alreadySolved: true };
    }

    // Vérifier si déjà démarré
    const existing = await models.ChallengeStart.findOne({
        where: { challenge_id: challengeId, team_id: teamId },
    });
    if (existing) {
        return {
            alreadyStarted: true,
            lockedAt: existing.locked_at,
        };
    }

    // Vérifier contraintes d'équipe
    const constraints = challenge.team_constraints_json;
    if (constraints) {
        const members = await models.TeamMember.findAll({
            where: { team_id: teamId },
        });

        if (constraints.teamRequired && members.length < 2) {
            throw new ChallengeCompositionLockedError();
        }
        if (constraints.minPlayersPerTeam && members.length < constraints.minPlayersPerTeam) {
            throw new ChallengeCompositionLockedError();
        }
        if (constraints.maxPlayersPerTeam && members.length > constraints.maxPlayersPerTeam) {
            throw new ChallengeCompositionLockedError();
        }
    }

    // Snapshot de l'équipe
    const members = await models.TeamMember.findAll({
        where: { team_id: teamId },
        include: [{ model: models.User, attributes: ['id', 'username'] }],
    });

    const snapshot = {
        members: members.map(m => ({
            id: m.User.id,
            username: m.User.username,
            role: m.role,
        })),
    };

    const start = await models.ChallengeStart.create({
        challenge_id: challengeId,
        team_id: teamId,
        started_by: userId,
        team_snapshot_json: snapshot,
        composition_locked: constraints?.allowLateJoin === false,
    });

    logger.info(`Challenge démarré: ${challengeId} par team ${teamId}`);

    return {
        id: challenge.id,
        status: 'in_progress',
        teamCompositionLocked: start.composition_locked,
        lockedAt: start.locked_at,
        teamSnapshot: snapshot,
    };
}

// ============================================
// GET /challenges/:id/team-status
// ============================================
async function getTeamStatus(challengeId, teamId) {
    if (!teamId) throw new NotTeamMemberError();

    const challenge = await models.Challenge.findByPk(challengeId);
    if (!challenge) throw new NotFoundError('Challenge');

    const constraints = challenge.team_constraints_json || {};
    const members = await models.TeamMember.findAll({
        where: { team_id: teamId },
        include: [{ model: models.User, attributes: ['id', 'username'] }],
    });

    const start = await models.ChallengeStart.findOne({
        where: { challenge_id: challengeId, team_id: teamId },
    });

    const pendingRequests = await models.JoinRequest.count({
        where: { team_id: teamId, status: 'pending' },
    });

    const canStart = !start && (await getChallengeStatus(challenge, teamId)) !== 'locked';
    const canAcceptNewMembers = !start?.composition_locked;

    return {
        challengeId,
        teamId,
        teamRequired: constraints.teamRequired || false,
        minPlayersPerTeam: constraints.minPlayersPerTeam || 1,
        maxPlayersPerTeam: constraints.maxPlayersPerTeam || null,
        currentMembersCount: members.length,
        allowLateJoin: constraints.allowLateJoin !== false,
        compositionLocked: start?.composition_locked || false,
        lockedAt: start?.locked_at || null,
        canStart,
        canAcceptNewMembers,
        pendingJoinRequestsCount: pendingRequests,
        members: members.map(m => ({
            id: m.User.id,
            username: m.User.username,
            role: m.role,
        })),
    };
}

// ============================================
// GET /challenges/terminal-config
// ============================================
async function getTerminalConfig(teamId) {
    if (!teamId) throw new NotTeamMemberError();

    const team = await models.Team.findByPk(teamId);
    if (!team) throw new NotFoundError('Équipe');

    // Extraire le numéro de l'équipe (team-01 → 01)
    const match = team.id.match(/team-(\d+)/);
    const teamNum = match ? match[1] : '01';

    // Générer un token WS éphémère (5 min)
    const { randomBytes } = require('crypto');
    const token = 'ws-otp-' + randomBytes(8).toString('hex');

    // Stocker le token en Redis avec TTL 5 min
    const { getRedisClient } = require('../config/redis');
    const redis = getRedisClient();
    await redis.setEx(`ws:token:${token}`, 300, JSON.stringify({
        teamId,
        userId: team.captain_id, // ou n'importe quel membre
        createdAt: new Date().toISOString(),
    }));

    return {
        success: true,
        teamId,
        wsUrl: `ws://term-${teamNum}.ctf.local/ws`,
        token,
        expiresIn: 300,
    };
}

// ============================================
// GET /challenges/:id/hints
// ============================================
async function getHints(challengeId, teamId) {
    const hints = await models.ChallengeHint.findAll({
        where: { challenge_id: challengeId },
        order: [['index_order', 'ASC']],
    });

    // 🔒 Ne jamais renvoyer le texte ici
    const unlocks = teamId ? await models.HintUnlock.findAll({
        where: { team_id: teamId },
    }) : [];
    const unlockMap = new Map(unlocks.map(u => [u.hint_id, u]));

    return hints.map(h => {
        const unlock = unlockMap.get(h.id);
        return {
            id: h.id,
            index: h.index_order,
            isFree: h.is_free,
            cost: h.cost,
            isUnlocked: h.is_free || !!unlock,
            unlockedAt: unlock?.created_at || null,
        };
    });
}

// ============================================
// GET /challenges/:id/hints/:hintId
// ============================================
async function getHintDetail(challengeId, hintId, teamId) {
    const hint = await models.ChallengeHint.findOne({
        where: { id: hintId, challenge_id: challengeId },
    });
    if (!hint) throw new NotFoundError('Indice');

    // Gratuit ?
    if (hint.is_free) {
        return {
            id: hint.id,
            index: hint.index_order,
            isFree: true,
            cost: 0,
            isUnlocked: true,
            text: hint.text,
            unlockedAt: new Date().toISOString(),
        };
    }

    // Déjà débloqué ?
    const unlock = await models.HintUnlock.findOne({
        where: { hint_id: hintId, team_id: teamId },
    });

    if (!unlock) throw new HintLockedError();

    return {
        id: hint.id,
        index: hint.index_order,
        isFree: false,
        cost: hint.cost,
        isUnlocked: true,
        text: hint.text,
        unlockedAt: unlock.created_at,
    };
}

// ============================================
// POST /challenges/:id/hints/:hintId/unlock
// ============================================
async function unlockHint({ challengeId, hintId, teamId, userId }) {
    if (!teamId) throw new NotTeamMemberError();

    const hint = await models.ChallengeHint.findOne({
        where: { id: hintId, challenge_id: challengeId },
    });
    if (!hint) throw new NotFoundError('Indice');

    // Gratuit ?
    if (hint.is_free) {
        return {
            hint: {
                id: hint.id,
                index: hint.index_order,
                text: hint.text,
                cost: 0,
                isUnlocked: true,
            },
            deductedPoints: 0,
            newTotalScore: await getTeamScore(teamId),
        };
    }

    // Déjà débloqué ?
    const existing = await models.HintUnlock.findOne({
        where: { hint_id: hintId, team_id: teamId },
    });
    if (existing) throw new HintAlreadyUnlockedError();

    // Transaction : déduire les points + créer unlock
    const result = await models.sequelize.transaction(async (tx) => {
        // Créer une soumission négative pour tracer la déduction
        await models.Submission.create({
            challenge_id: challengeId,
            team_id: teamId,
            user_id: userId,
            flag_submitted: `__HINT_UNLOCK__:${hintId}`,
            is_correct: 0,
            points_earned: -hint.cost,
            is_first_blood: 0,
        }, { transaction: tx });

        await models.HintUnlock.create({
            hint_id: hintId,
            team_id: teamId,
            user_id: userId,
            points_deducted: hint.cost,
        }, { transaction: tx });

        const newScore = await getTeamScore(teamId);

        return {
            hint: {
                id: hint.id,
                index: hint.index_order,
                text: hint.text,
                cost: hint.cost,
                isUnlocked: true,
            },
            deductedPoints: hint.cost,
            newTotalScore: newScore,
        };
    });

    await cacheDelPattern('scoreboard:*');

    await notificationService.create({
        userId,
        type: 'HINT_UNLOCKED',
        title: 'Indice débloqué',
        message: `Vous avez débloqué un indice (-${hint.cost} points).`,
        severity: 'info',
        payload: { challengeId, hintId },
    });

    logger.info(`Indice débloqué: hint ${hintId} par team ${teamId} (-${hint.cost} pts)`);

    return result;
}

async function getTeamScore(teamId) {
    const [rows] = await models.sequelize.query(`
        SELECT COALESCE(SUM(points_earned), 0) AS total
        FROM submissions
        WHERE team_id = :teamId
    `, { replacements: { teamId } });
    return rows[0]?.total || 0;
}

module.exports = {
    listChallenges,
    getChallengeDetail,
    submitFlag,
    uploadSubmission,
    deleteSubmission,
    getSolves,
    startChallenge,
    getTeamStatus,
    getTerminalConfig,
    getHints,
    getHintDetail,
    unlockHint,
    // Helpers exportés pour d'autres modules
    getChallengeStatus,
    getAttemptsRemaining,
};