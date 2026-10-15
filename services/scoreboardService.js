const { Op } = require('sequelize');
const models = require('../models');
const logger = require('../lib/logger');
const settingsService = require('./settingsService');
const { cacheGet, cacheSet, cacheDel, cacheDelPattern } = require('../lib/redis');

const CACHE_TTL_MOUNTAIN = 2;    // 2 secondes
const CACHE_TTL_LEADERBOARD = 2; // 2 secondes
const CACHE_TTL_TEAM = 5;        // 5 secondes

// ============================================
// VUE MONTAGNE
// ============================================

/**
 * GET /scoreboard/mountain
 * Retourne la position de chaque équipe sur la montagne
 */
async function getMountain() {
    // 1. Vérifier le cache
    const cached = await cacheGet('scoreboard:mountain');
    if (cached) return cached;

    // 2. Vérifier si gelé
    const { frozen } = await settingsService.isScoreboardFrozen();

    // 3. Récupérer tous les challenges publiés pour connaître totalLevels
    const challenges = await models.Challenge.findAll({
        where: { status: 'published' },
        attributes: ['id', 'calculated_level'],
    });

    const totalLevels = challenges.length > 0
        ? Math.max(...challenges.map(c => c.calculated_level))
        : 0;

    // 4. Récupérer toutes les équipes non dissoutes
    const teams = await models.Team.findAll({
        where: { dissolved_at: null },
        attributes: ['id', 'name', 'logo_url', 'color'],
    });

    // 5. Pour chaque équipe, calculer le niveau max atteint
    const teamPositions = [];

    for (const team of teams) {
        // Trouver le challenge résolu avec le niveau le plus élevé
        const solvedChallenges = await models.Submission.findAll({
            where: {
                team_id: team.id,
                is_correct: true,
            },
            include: [{
                model: models.Challenge,
                attributes: ['calculated_level'],
            }],
            order: [[models.Challenge, 'calculated_level', 'DESC']],
            limit: 1,
        });

        const currentLevel = solvedChallenges.length > 0
            ? solvedChallenges[0].Challenge.calculated_level
            : 0;

        // Dernière résolution à ce niveau
        const lastSolve = await models.Submission.findOne({
            where: {
                team_id: team.id,
                is_correct: true,
            },
            include: [{
                model: models.Challenge,
                where: { calculated_level: currentLevel },
                attributes: [],
            }],
            order: [['created_at', 'DESC']],
        });

        teamPositions.push({
            teamId: team.id,
            teamName: team.name,
            logoUrl: team.logo_url,
            color: team.color,
            currentLevel,
            lastLevelClearedAt: lastSolve?.created_at || null,
        });
    }

    // 6. Trier par niveau DESC, puis par lastLevelClearedAt ASC
    teamPositions.sort((a, b) => {
        if (b.currentLevel !== a.currentLevel) {
            return b.currentLevel - a.currentLevel;
        }
        if (!a.lastLevelClearedAt) return 1;
        if (!b.lastLevelClearedAt) return -1;
        return new Date(a.lastLevelClearedAt) - new Date(b.lastLevelClearedAt);
    });

    const result = {
        totalLevels,
        freezeActive: frozen,
        teams: teamPositions,
    };

    // 7. Mettre en cache
    await cacheSet('scoreboard:mountain', result, CACHE_TTL_MOUNTAIN);

    return result;
}

// ============================================
// LEADERBOARD
// ============================================

/**
 * GET /scoreboard/leaderboard
 * Classement complet avec pagination
 */
async function getLeaderboard(limit = 50, offset = 0) {
    // 1. Vérifier le cache (si pas de pagination custom)
    if (limit === 50 && offset === 0) {
        const cached = await cacheGet('scoreboard:leaderboard');
        if (cached) return cached;
    }

    // 2. Vérifier si gelé
    const { frozen } = await settingsService.isScoreboardFrozen();

    // 3. Récupérer le nombre total de challenges publiés
    const totalChallenges = await models.Challenge.count({
        where: { status: 'published' },
    });

    // 4. Récupérer toutes les équipes non dissoutes avec leurs stats
    const teams = await models.Team.findAll({
        where: { dissolved_at: null },
        attributes: ['id', 'name', 'logo_url'],
        include: [{
            model: models.User,
            as: 'members',
            attributes: ['full_name'],
            through: { attributes: [] },
        }],
    });

    // 5. Calculer les stats pour chaque équipe
    const entries = [];

    for (const team of teams) {
        // Score total
        const [scoreRows] = await models.sequelize.query(`
            SELECT 
                COALESCE(SUM(points_earned), 0) AS total_points,
                COUNT(DISTINCT challenge_id) AS solved_count,
                COUNT(DISTINCT CASE WHEN is_first_blood = 1 THEN challenge_id END) AS first_blood_count,
                MAX(created_at) AS last_solve
            FROM submissions
            WHERE team_id = :teamId AND is_correct = 1
        `, { replacements: { teamId: team.id } });

        const stats = scoreRows[0] || {
            total_points: 0,
            solved_count: 0,
            first_blood_count: 0,
            last_solve: null,
        };

        entries.push({
            teamId: team.id,
            teamName: team.name,
            logoUrl: team.logo_url,
            members: (team.members || []).map(m => m.full_name),
            points: Number(stats.total_points),
            solvedCount: Number(stats.solved_count),
            totalChallenges,
            progressPercent: totalChallenges > 0
                ? Math.round((Number(stats.solved_count) / totalChallenges) * 100)
                : 0,
            firstBloodCount: Number(stats.first_blood_count),
            lastSolveTimestamp: stats.last_solve,
        });
    }

    // 6. Trier par points DESC, puis par lastSolve ASC
    entries.sort((a, b) => {
        if (b.points !== a.points) {
            return b.points - a.points;
        }
        if (!a.lastSolveTimestamp) return 1;
        if (!b.lastSolveTimestamp) return -1;
        return new Date(a.lastSolveTimestamp) - new Date(b.lastSolveTimestamp);
    });

    // 7. Ajouter le rang
    entries.forEach((entry, index) => {
        entry.rank = index + 1;
    });

    // 8. Pagination
    const paginatedEntries = entries.slice(offset, offset + limit);

    const result = {
        freezeActive: frozen,
        updatedAt: new Date().toISOString(),
        entries: paginatedEntries,
        total: entries.length,
        limit,
        offset,
    };

    // 9. Mettre en cache (seulement la page par défaut)
    if (limit === 50 && offset === 0) {
        await cacheSet('scoreboard:leaderboard', result, CACHE_TTL_LEADERBOARD);
    }

    return result;
}

// ============================================
// DÉTAIL ÉQUIPE
// ============================================

/**
 * GET /scoreboard/team/:teamId
 */
async function getTeamDetail(teamId) {
    // 1. Vérifier le cache
    const cacheKey = `scoreboard:team:${teamId}`;
    const cached = await cacheGet(cacheKey);
    if (cached) return cached;

    // 2. Récupérer l'équipe
    const team = await models.Team.findOne({
        where: { id: teamId, dissolved_at: null },
        attributes: ['id', 'name'],
    });

    if (!team) {
        const { NotFoundError } = require('../lib/errors');
        throw new NotFoundError('Équipe');
    }

    // 3. Récupérer les challenges résolus
    const solved = await models.Submission.findAll({
        where: {
            team_id: teamId,
            is_correct: true,
        },
        include: [{
            model: models.Challenge,
            attributes: ['id', 'title', 'points'],
        }],
        order: [['created_at', 'ASC']],
    });

    // 4. Calculer le score total
    const points = solved.reduce((sum, s) => sum + s.points_earned, 0);

    // 5. Calculer le rang
    const allTeams = await models.Team.findAll({
        where: { dissolved_at: null },
        attributes: ['id'],
    });

    const teamScores = [];
    for (const t of allTeams) {
        const [rows] = await models.sequelize.query(`
            SELECT COALESCE(SUM(points_earned), 0) AS total
            FROM submissions
            WHERE team_id = :teamId AND is_correct = 1
        `, { replacements: { teamId: t.id } });
        teamScores.push({ teamId: t.id, points: Number(rows[0]?.total || 0) });
    }

    teamScores.sort((a, b) => b.points - a.points);
    const rank = teamScores.findIndex(ts => ts.teamId === teamId) + 1;

    const result = {
        teamId: team.id,
        teamName: team.name,
        rank,
        points,
        solved: solved.map(s => ({
            challengeId: s.Challenge.id,
            title: s.Challenge.title,
            points: s.Challenge.points,
            solvedAt: s.created_at,
            isFirstBlood: s.is_first_blood,
        })),
    };

    // 6. Mettre en cache
    await cacheSet(cacheKey, result, CACHE_TTL_TEAM);

    return result;
}

// ============================================
// INVALIDATION CACHE
// ============================================

/**
 * Invalide tous les caches scoreboard
 * Appelé après chaque soumission de flag
 */
async function invalidateCache() {
    await cacheDel('scoreboard:mountain');
    await cacheDel('scoreboard:leaderboard');
    await cacheDelPattern('scoreboard:team:*');

    logger.debug('Cache scoreboard invalidé');
}

/**
 * Recalcule manuellement les niveaux des challenges
 * (utile après modification admin)
 */
async function recalculateLevels() {
    const challenges = await models.Challenge.findAll({
        order: [['order_index', 'ASC']],
    });

    // Calculer les niveaux basés sur l'ordre
    let currentLevel = 1;
    let previousPoints = null;

    for (const challenge of challenges) {
        if (previousPoints !== null && challenge.points !== previousPoints) {
            currentLevel++;
        }

        await challenge.update({ calculated_level: currentLevel });
        previousPoints = challenge.points;
    }

    logger.info(`Niveaux recalculés: ${challenges.length} challenges`);

    // Invalider le cache
    await invalidateCache();
}

module.exports = {
    getMountain,
    getLeaderboard,
    getTeamDetail,
    invalidateCache,
    recalculateLevels,
};