const express = require('express');
const router = express.Router();
const { query } = require('express-validator');

const { validate } = require('../lib/validators');
const scoreboardService = require('../services/scoreboardService');

// =====================================================================
// GET /scoreboard/mountain
// =====================================================================
router.get('/mountain', async (req, res, next) => {
    try {
        res.json(await scoreboardService.getMountain());
    } catch (err) { next(err); }
});

// =====================================================================
// GET /scoreboard/leaderboard
// =====================================================================
router.get(
    '/leaderboard',
    validate([
        query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
        query('offset').optional().isInt({ min: 0 }).toInt(),
    ]),
    async (req, res, next) => {
        try {
            const limit = parseInt(req.query.limit) || 50;
            const offset = parseInt(req.query.offset) || 0;

            res.json(await scoreboardService.getLeaderboard(limit, offset));
        } catch (err) { next(err); }
    }
);

// =====================================================================
// GET /scoreboard/team/:teamId
// =====================================================================
router.get('/team/:teamId', async (req, res, next) => {
    try {
        res.json(await scoreboardService.getTeamDetail(req.params.teamId));
    } catch (err) { next(err); }
});

module.exports = router;