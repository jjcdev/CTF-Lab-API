const models = require('../models');
const logger = require('../lib/logger');
const { generateId, PREFIXES } = require('../lib/ids');

/**
 * Crée un log d'audit automatique
 */
async function logAudit({ actorId, action, targetType, targetId, ip, userAgent, details }) {
    try {
        await models.AuditLog.create({
            id: generateId(PREFIXES.AUDIT_LOG),
            actor_id: actorId,
            action,
            target_type: targetType || null,
            target_id: targetId || null,
            ip_address: ip || null,
            user_agent: userAgent || null,
            details_json: details || null,
        });
    } catch (err) {
        logger.error('Erreur création audit log', { error: err.message });
    }
}

/**
 * Middleware Express pour logger automatiquement les actions admin
 */
function auditMiddleware(action, targetTypeExtractor, targetIdExtractor) {
    return async (req, res, next) => {
        // Intercepter la réponse
        const originalJson = res.json.bind(res);
        res.json = function(data) {
            // Si succès, logger
            if (data.success !== false) {
                const targetType = typeof targetTypeExtractor === 'function'
                    ? targetTypeExtractor(req)
                    : targetTypeExtractor;
                const targetId = typeof targetIdExtractor === 'function'
                    ? targetIdExtractor(req)
                    : targetIdExtractor;

                logAudit({
                    actorId: req.user?.id,
                    action,
                    targetType,
                    targetId,
                    ip: req.ip,
                    userAgent: req.get('user-agent'),
                    details: req.body,
                });
            }
            return originalJson(data);
        };

        next();
    };
}

module.exports = {
    logAudit,
    auditMiddleware,
};