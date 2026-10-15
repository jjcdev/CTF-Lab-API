const express = require('express');
const router = express.Router();
const { body } = require('express-validator');

const { validate } = require('../../lib/validators');
const settingsService = require('../../services/settingsService');
const scoreboardService = require('../../services/scoreboardService');
const logger = require('../../lib/logger');

// =====================================================================
// GET /admin/settings
// =====================================================================
router.get('/', async (req, res, next) => {
    try {
        const settings = await settingsService.getAllSettings();
        res.json(settings);
    } catch (err) {
        next(err);
    }
});

// =====================================================================
// PUT /admin/settings
// =====================================================================
router.put(
    '/',
    validate([
        body('ctfState').optional().isIn(['paused', 'running', 'finished']),
        body('scoreboardFrozen').optional().isBoolean(),
        body('maxMembersPerTeam').optional().isInt({ min: 1 }),
        body('rateLimitSeconds').optional().isInt({ min: 0 }),
        body('requireApprovalForTeams').optional().isBoolean(),
        body('registrationOpen').optional().isBoolean(),
        body('eventStart').optional().isISO8601(),
        body('eventEnd').optional().isISO8601(),
        body('freezeBeforeEndSeconds').optional().isInt({ min: 0 }),
    ]),
    async (req, res, next) => {
        try {
            // Le middleware requireAdminAccess a déjà vérifié l'adminKey ou le JWT
            const updates = { ...req.body };
            delete updates.adminKey; // On ne stocke pas la clé dans la BDD

            const result = await settingsService.updateSettings(updates, req.user.id);

            logger.audit('Paramètres globaux mis à jour', { 
                actor: req.user.id, 
                updatedKeys: Object.keys(result) 
            });

            res.json({
                success: true,
                message: 'Paramètres mis à jour avec succès.',
                updated: result,
            });
        } catch (err) {
            next(err);
        }
    }
);

// =====================================================================
// POST /admin/system/maintenance
// =====================================================================
router.post(
    '/system/maintenance',
    validate([
        body('durationSeconds').isInt({ min: 60, max: 86400 }),
        body('message').trim().notEmpty().isLength({ max: 500 }),
    ]),
    async (req, res, next) => {
        try {
            const { durationSeconds, message } = req.body;
            const result = await settingsService.enableMaintenance(durationSeconds, message);

            logger.audit('Mode maintenance activé', { 
                actor: req.user.id, 
                durationSeconds, 
                message 
            });

            res.json({
                success: true,
                message: `Mode maintenance activé pour ${durationSeconds} secondes.`,
                maintenance: result,
            });
        } catch (err) {
            next(err);
        }
    }
);

// =====================================================================
// POST /admin/scoreboard/recalculate
// =====================================================================
router.post(
    '/scoreboard/recalculate',
    validate([
        body('alsoRecalculateLevels').optional().isBoolean(),
    ]),
    async (req, res, next) => {
        try {
            if (req.body.alsoRecalculateLevels) {
                await scoreboardService.recalculateLevels();
            } else {
                await scoreboardService.invalidateCache();
            }

            logger.audit('Scoreboard recalculé manuellement', { 
                actor: req.user.id,
                alsoRecalculateLevels: req.body.alsoRecalculateLevels || false
            });

            res.json({
                success: true,
                message: 'Scoreboard recalculé et cache invalidé.',
            });
        } catch (err) {
            next(err);
        }
    }
);

module.exports = router;