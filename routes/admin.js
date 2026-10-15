const express = require('express');
const router = express.Router();
const { forceSyncSchema, getSchemaStatus } = require('../config/database');
const logger = require('../lib/logger');

/**
 * GET /admin/database/status
 * Vérifie l'état de synchronisation
 */
router.get('/database/status', (req, res) => {
    try {
        const status = getSchemaStatus();
        res.json({
            success: true,
            status,
            needsSync: status.some(s => s.needsSync),
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: { code: 'DATABASE_ERROR', message: err.message },
        });
    }
});

/**
 * POST /admin/database/sync
 * Force la synchronisation du schéma
 */
router.post('/database/sync', (req, res) => {
    try {
        logger.audit('Synchronisation schéma forcée', {
            actor: req.user?.id,
            ip: req.ip,
        });

        const result = forceSyncSchema();

        res.json({
            success: true,
            message: 'Schéma synchronisé avec succès',
            result,
        });
    } catch (err) {
        logger.error('Échec synchronisation schéma', { error: err.message });
        res.status(500).json({
            success: false,
            error: { code: 'SYNC_FAILED', message: err.message },
        });
    }
});

module.exports = router;