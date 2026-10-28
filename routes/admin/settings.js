const express = require('express');
const router = express.Router();
const { body } = require('express-validator');

const { validate } = require('../../lib/validators');
const settingsService = require('../../services/settingsService');
const { auditMiddleware } = require('../../middleware/auditMiddleware');

router.get('/', async (req, res, next) => {
    try {
        const settings = await settingsService.getAllSettings();
        res.json(settings);
    } catch (err) {
        next(err);
    }
});

router.put('/', validate([
    body('platformName').optional().isString(),
    body('ctfState').optional().isIn(['paused', 'running', 'finished']),
    body('registrationOpen').optional().isBoolean(),
    body('scoreboardFrozen').optional().isBoolean(),
    body('maxMembersPerTeam').optional().isInt({ min: 1 }),
    body('rateLimitSeconds').optional().isInt({ min: 1 }),
    body('osint_default_mode').optional().isIn(['simulated', 'hybrid', 'real']),
    body('osint_allow_internet').optional().isBoolean(),
    body('osint_max_requests_per_team').optional().isInt({ min: 10 }),
    body('site_default_robots_txt').optional().isString(),
    body('site_auto_deploy').optional().isBoolean(),
    body('site_network_isolation_level').optional().isIn(['strict', 'permissive']),
    body('auto_calc_levels').optional().isBoolean(),
    body('level_calculation_formula').optional().isIn(['dynamic', 'static']),
    body('first_blood_bonus_points').optional().isInt({ min: 0 }),
    body('maintenance_message').optional().isString(),
    body('maintenance_until').optional().isString(),
]), auditMiddleware('SETTINGS_UPDATED', 'system', 'global'), async (req, res, next) => {
    try {
        const updated = await settingsService.updateSettings(req.body, req.user.id);
        res.json({ success: true, message: 'Paramètres mis à jour.', settings: updated });
    } catch (err) {
        next(err);
    }
});

router.post('/reset', auditMiddleware('SETTINGS_RESET', 'system', 'global'), async (req, res, next) => {
    try {
        const defaults = await settingsService.resetToDefaults(req.user.id);
        res.json({ success: true, message: 'Paramètres réinitialisés.', settings: defaults });
    } catch (err) {
        next(err);
    }
});

module.exports = router;