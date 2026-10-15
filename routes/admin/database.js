const express = require('express');
const router = express.Router();
const { syncDatabase } = require('../../config/database');
const logger = require('../../lib/logger');

// GET /api/v1/admin/database/status
router.get('/status', (req, res) => {
    res.status(501).json({ message: 'À implémenter avec schemaSync Sequelize' });
});

// POST /api/v1/admin/database/sync
router.post('/sync', async (req, res, next) => {
    try {
        logger.audit('Synchronisation schéma forcée', {
            actor: req.user.id,
            ip: req.ip,
        });

        await syncDatabase(true);

        res.json({
            success: true,
            message: 'Schéma synchronisé avec succès',
        });
    } catch (err) {
        next(err);
    }
});

module.exports = router;