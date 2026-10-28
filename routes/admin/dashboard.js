const express = require('express');
const router = express.Router();
const dashboardService = require('../../services/dashboardService');

router.get('/', async (req, res, next) => {
    try {
        res.json(await dashboardService.getDashboard());
    } catch (err) { next(err); }
});

module.exports = router;
