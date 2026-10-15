const models = require('../models');

/**
 * Export scores en CSV
 */
async function exportScoresCsv() {
    const [rows] = await models.sequelize.query(`
        SELECT 
            t.id AS team_id,
            t.name AS team_name,
            COALESCE(SUM(s.points_earned), 0) AS points,
            COUNT(DISTINCT CASE WHEN s.is_correct = 1 THEN s.challenge_id END) AS solved_count,
            MAX(CASE WHEN s.is_correct = 1 THEN s.created_at END) AS last_solve
        FROM teams t
        LEFT JOIN submissions s ON t.id = s.team_id AND s.is_correct = 1
        WHERE t.dissolved_at IS NULL
        GROUP BY t.id
        ORDER BY points DESC
    `);

    // Ajouter le rang
    rows.forEach((row, idx) => {
        row.rank = idx + 1;
    });

    // Générer CSV
    const headers = ['rank', 'team_id', 'team_name', 'points', 'solved_count', 'last_solve'];
    const csvLines = [headers.join(',')];

    for (const row of rows) {
        csvLines.push([
            row.rank,
            row.team_id,
            `"${row.team_name.replace(/"/g, '""')}"`,
            row.points,
            row.solved_count,
            row.last_solve || '',
        ].join(','));
    }

    return csvLines.join('\n');
}

/**
 * Export submissions en CSV
 */
async function exportSubmissionsCsv() {
    const rows = await models.Submission.findAll({
        include: [
            { model: models.Team, attributes: ['name'] },
            { model: models.Challenge, attributes: ['title'] },
            { model: models.User, as: 'submitter', attributes: ['username'] },
        ],
        order: [['created_at', 'ASC']],
    });

    const headers = ['id', 'team_id', 'team_name', 'challenge_id', 'challenge_title', 'user_id', 'username', 'flag_submitted', 'is_correct', 'points_earned', 'is_first_blood', 'created_at'];
    const csvLines = [headers.join(',')];

    for (const row of rows) {
        csvLines.push([
            row.id,
            row.team_id,
            `"${(row.Team?.name || '').replace(/"/g, '""')}"`,
            row.challenge_id,
            `"${(row.Challenge?.title || '').replace(/"/g, '""')}"`,
            row.user_id,
            `"${(row.submitter?.username || '').replace(/"/g, '""')}"`,
            `"${row.flag_submitted.replace(/"/g, '""')}"`,
            row.is_correct,
            row.points_earned,
            row.is_first_blood,
            row.created_at,
        ].join(','));
    }

    return csvLines.join('\n');
}

module.exports = {
    exportScoresCsv,
    exportSubmissionsCsv,
};