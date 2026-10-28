const { Op } = require('sequelize');
const { execSync } = require('child_process');
const { getSequelize } = require('../config/database'); // <-- AJOUT CRUCIAL

const models = require('../models');
const config = require('../config');
const settingsService = require('./settingsService');

/**
 * Récupère les stats du dashboard admin
 */
async function getDashboard() {
    const settings = await settingsService.getAllSettings();
    const sequelize = getSequelize(); // <-- On récupère l'instance ici

    // Compteurs
    const users = await models.User.count();
    const teams = await models.Team.count({ where: { dissolved_at: null } });
    const challenges = await models.Challenge.count();
    const publishedChallenges = await models.Challenge.count({ where: { status: 'published' } });
    const totalSubmissions = await models.Submission.count();
    const correctSubmissions = await models.Submission.count({ where: { is_correct: true } });
    const pendingJoinRequests = await models.JoinRequest.count({ where: { status: 'pending' } });

    // Conteneurs
    let containersRunning = 0;
    let containersStopped = 0;
    try {
        const output = execSync(
            'docker ps -a --filter "label=ctf-lab=true" --format "{{.Status}}"',
            { encoding: 'utf-8' }
        );
        const lines = output.split('\n').filter(l => l.trim());
        containersRunning = lines.filter(l => l.toLowerCase().includes('up')).length;
        containersStopped = lines.length - containersRunning;
    } catch (err) {
        // Ignorer si Docker n'est pas dispo ou aucun conteneur
    }

    // Sécurité
    const oneHourAgo = new Date(Date.now() - 3600 * 1000);
    const alertsLastHour = await models.SecurityLog.count({
        where: { created_at: { [Op.gt]: oneHourAgo } },
    });
    const bannedMacs = await models.BannedMac.count();
    const bannedUsers = await models.User.count({ where: { is_banned: true } });

    // Top équipes
    const [topTeams] = await sequelize.query(`
        SELECT 
            t.id AS "teamId",
            t.name AS "teamName",
            COALESCE(SUM(s.points_earned), 0) AS points
        FROM teams t
        LEFT JOIN submissions s ON t.id = s.team_id AND s.is_correct = 1
        WHERE t.dissolved_at IS NULL
        GROUP BY t.id
        ORDER BY points DESC
        LIMIT 5
    `);

    return {
        ctfState: settings.ctfState || 'paused',
        uptimeSeconds: Math.floor(process.uptime()),
        counters: {
            users,
            teams,
            challenges,
            publishedChallenges,
            totalSubmissions,
            correctSubmissions,
            pendingJoinRequests,
        },
        containers: {
            running: containersRunning,
            stopped: containersStopped,
        },
        security: {
            alertsLastHour,
            bannedMacs,
            bannedUsers,
        },
        topTeams: topTeams.map(t => ({
            rank: topTeams.indexOf(t) + 1,
            teamId: t.teamId,
            teamName: t.teamName,
            points: Number(t.points),
        })),
    };
}

module.exports = {
    getDashboard,
};