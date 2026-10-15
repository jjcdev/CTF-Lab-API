const express = require('express');
const router = express.Router();

const exportService = require('../../services/exportService');

// =====================================================================
// GET /admin/export/scores.csv
// =====================================================================
router.get('/scores.csv', async (req, res, next) => {
    try {
        const csvContent = await exportService.exportScoresCsv();
        
        res.set({
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="scores.csv"',
        });
        
        res.send(csvContent);
    } catch (err) {
        next(err);
    }
});

// =====================================================================
// GET /admin/export/submissions.csv
// =====================================================================
router.get('/submissions.csv', async (req, res, next) => {
    try {
        const csvContent = await exportService.exportSubmissionsCsv();
        
        res.set({
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="submissions.csv"',
        });
        
        res.send(csvContent);
    } catch (err) {
        next(err);
    }
});

module.exports = router;