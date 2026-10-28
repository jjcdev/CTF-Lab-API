const models = require('../models');
const logger = require('../lib/logger');
const settingsService = require('./settingsService');
const { getSequelize } = require('../config/database');
const { cacheGet, cacheSet, cacheDel, cacheDelPattern } = require('../lib/redis');

const CACHE_TTL_MOUNTAIN = 2;
const CACHE_TTL_LEADERBOARD = 2;
const CACHE_TTL_TEAM = 5;

async function getMountain() {
    const cached = await cacheGet('scoreboard:mountain');
    if (cached) return cached;

    const { frozen } = await settingsService.isScoreboardFrozen();

    const challenges = await models.Challenge.findAll({
        where: { status: 'published' },
        attributes: ['id', 'calculated_level'],
    });

    const totalLevels = challenges.length > 0
        ? Math.max(...challenges.map(c => c.calculated_level))
        : 0;

    const teams = await models.Team.findAll({
        where: { dissolved_at: null },
        attributes: ['id', 'name', 'logo_url', 'color'],
    });

    const teamPositions = [];

    for (const team of teams) {
        const solvedChallenges = await models.Submission.findAll({
            where: { team_id: team.id, is_correct: true },
            include: [{ model: models.Challenge, as: 'challenge', attributes: ['calculated_level'] }],
            order: [[{ model: models.Challenge, as: 'challenge' }, 'calculated_level', 'DESC']],
            limit: 1,
        });

        const currentLevel = solvedChallenges.length > 0
            ? solvedChallenges[0].challenge.calculated_level
            : 0;

        const lastSolve = await models.Submission.findOne({
            where: { team_id: team.id, is_correct: true },
            include: [{
                model: models.Challenge,
                as: 'challenge',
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

    teamPositions.sort((a, b) => {
        if (b.currentLevel !== a.currentLevel) return b.currentLevel - a.currentLevel;
        if (!a.lastLevelClearedAt) return 1;
        if (!b.lastLevelClearedAt) return -1;
        return new Date(a.lastLevelClearedAt) - new Date(b.lastLevelClearedAt);
    });

    const result = { totalLevels, freezeActive: frozen, teams: teamPositions };
    await cacheSet('scoreboard:mountain', result, CACHE_TTL_MOUNTAIN);
    return result;
}

async function getLeaderboard(limit = 50, offset = 0) {
    const useCache = limit === 50 && offset === 0;
    if (useCache) {
        const cached = await cacheGet('scoreboard:leaderboard');
        if (cached) return cached;
    }

    const { frozen } = await settingsService.isScoreboardFrozen();
    const totalChallenges = await models.Challenge.count({ where: { status: 'published' } });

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

    const entries = [];
    const seq = getSequelize();

    for (const team of teams) {
        const [scoreRows] = await seq.query(`
            SELECT
                COALESCE(SUM(points_earned), 0) AS total_points,
                COUNT(DISTINCT challenge_id) AS solved_count,
                COUNT(DISTINCT CASE WHEN is_first_blood = 1 THEN challenge_id END) AS first_blood_count,
                MAX(created_at) AS last_solve
            FROM submissions
            WHERE team_id = :teamId AND is_correct = 1
        `, { replacements: { teamId: team.id } });

        const stats = scoreRows[0] || {
            total_points: 0, solved_count: 0, first_blood_count: 0, last_solve: null,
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

    entries.sort((a, b) => {
        if (b.points !== a.points) return b.points - a.points;
        if (!a.lastSolveTimestamp) return 1;
        if (!b.lastSolveTimestamp) return -1;
        return new Date(a.lastSolveTimestamp) - new Date(b.lastSolveTimestamp);
    });

    entries.forEach((entry, index) => { entry.rank = index + 1; });

    const paginated = entries.slice(offset, offset + limit);
    const result = {
        freezeActive: frozen,
        updatedAt: new Date().toISOString(),
        entries: paginated,
        total: entries.length,
        limit,
        offset,
    };

    if (useCache) {
        await cacheSet('scoreboard:leaderboard', result, CACHE_TTL_LEADERBOARD);
    }

    return result;
}

async function getTeamDetail(teamId) {
    const cacheKey = `scoreboard:team:${teamId}`;
    const cached = await cacheGet(cacheKey);
    if (cached) return cached;

    const team = await models.Team.findOne({
        where: { id: teamId, dissolved_at: null },
        attributes: ['id', 'name'],
    });

    if (!team) {
        const { NotFoundError } = require('../lib/errors');
        throw new NotFoundError('Équipe');
    }

    const solved = await models.Submission.findAll({
        where: { team_id: teamId, is_correct: true },
        include: [{ model: models.Challenge, as: 'challenge', attributes: ['id', 'title', 'points'] }],
        order: [['created_at', 'ASC']],
    });

    const points = solved.reduce((sum, s) => sum + s.points_earned, 0);

    const [rankRows] = await getSequelize().query(`
        WITH team_scores AS (
            SELECT t.id, COALESCE(SUM(s.points_earned), 0) AS total
            FROM teams t
            LEFT JOIN submissions s ON t.id = s.team_id AND s.is_correct = 1
            WHERE t.dissolved_at IS NULL
            GROUP BY t.id
        )
        SELECT COUNT(*) + 1 AS rank
        FROM team_scores
        WHERE total > (SELECT total FROM team_scores WHERE id = :teamId)
    `, { replacements: { teamId } });

    const result = {
        teamId: team.id,
        teamName: team.name,
        rank: Number(rankRows[0]?.rank || 1),
        points,
        solved: solved.map(s => ({
            challengeId: s.challenge.id,
            title: s.challenge.title,
            points: s.challenge.points,
            solvedAt: s.created_at,
            isFirstBlood: s.is_first_blood,
        })),
    };

    await cacheSet(cacheKey, result, CACHE_TTL_TEAM);
    return result;
}

async function invalidateCache() {
    await cacheDel('scoreboard:mountain');
    await cacheDel('scoreboard:leaderboard');
    await cacheDelPattern('scoreboard:team:*');
    logger.debug('Cache scoreboard invalidé');
}

async function recalculateLevels() {
    const challenges = await models.Challenge.findAll({ order: [['order_index', 'ASC']] });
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
    await invalidateCache();
}

module.exports = { getMountain, getLeaderboard, getTeamDetail, invalidateCache, recalculateLevels };