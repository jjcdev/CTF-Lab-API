const express = require('express');
const router = express.Router();
const exportService = require('../../services/exportService');

router.get('/scores.csv', async (req, res, next) => {
    try {
        const csv = await exportService.exportScoresCsv();
        res.set({
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="scores.csv"',
        });
        res.send(csv);
    } catch (err) { next(err); }
});

router.get('/submissions.csv', async (req, res, next) => {
    try {
        const csv = await exportService.exportSubmissionsCsv();
        res.set({
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="submissions.csv"',
        });
        res.send(csv);
    } catch (err) { next(err); }
});

module.exports = router;