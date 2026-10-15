const express = require('express');
const router = express.Router();
const { query, param } = require('express-validator');

const { validate } = require('../../lib/validators');
const securityService = require('../../services/securityService');

// =====================================================================
// GET /admin/security/logs
// =====================================================================
router.get(
    '/logs',
    validate([
        query('severity').optional().isIn(['low', 'medium', 'high', 'critical']),
        query('type').optional().trim(),
        query('resolved').optional().isBoolean(),
        query('page').optional().isInt({ min: 1 }).toInt(),
        query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
    ]),
    async (req, res, next) => {
        try {
            const result = await securityService.listSecurityLogs({
                severity: req.query.severity,
                type: req.query.type,
                resolved: req.query.resolved,
                page: parseInt(req.query.page) || 1,
                limit: parseInt(req.query.limit) || 50,
            });
            res.json(result);
        } catch (err) {
            next(err);
        }
    }
);

// =====================================================================
// POST /admin/security/logs/:id/resolve
// =====================================================================
router.post(
    '/logs/:id/resolve',
    validate([
        param('id').trim().notEmpty(),
    ]),
    async (req, res, next) => {
        try {
            await securityService.resolveSecurityLog(req.params.id, req.user.id);
            res.json({
                success: true,
                message: 'Alerte de sécurité marquée comme résolue.',
            });
        } catch (err) {
            next(err);
        }
    }
);

// =====================================================================
// GET /admin/security/audit
// =====================================================================
router.get(
    '/audit',
    validate([
        query('action').optional().trim(),
        query('targetType').optional().trim(),
        query('actorId').optional().trim(),
        query('page').optional().isInt({ min: 1 }).toInt(),
        query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
    ]),
    async (req, res, next) => {
        try {
            const result = await securityService.listAuditLogs({
                action: req.query.action,
                targetType: req.query.targetType,
                actorId: req.query.actorId,
                page: parseInt(req.query.page) || 1,
                limit: parseInt(req.query.limit) || 50,
            });
            res.json(result);
        } catch (err) {
            next(err);
        }
    }
);

module.exports = router;