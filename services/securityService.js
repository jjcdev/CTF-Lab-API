const { Op } = require('sequelize');

const models = require('../models');
const logger = require('../lib/logger');
const { NotFoundError } = require('../lib/errors');

/**
 * Liste les logs de sécurité
 */
async function listSecurityLogs({ severity, type, resolved, page = 1, limit = 50 }) {
    const where = {};
    if (severity) where.severity = severity;
    if (type) where.type = type;
    if (resolved !== undefined) where.resolved = resolved === 'true' || resolved === true;

    const { count, rows } = await models.SecurityLog.findAndCountAll({
        where,
        include: [
            { model: models.Team, attributes: ['id', 'name'] },
            { model: models.User, as: 'relatedUser', attributes: ['id', 'username'] },
            { model: models.User, as: 'resolver', attributes: ['id', 'username'] },
        ],
        order: [['created_at', 'DESC']],
        limit,
        offset: (page - 1) * limit,
    });

    return {
        total: count,
        page,
        limit,
        entries: rows.map(log => ({
            id: log.id,
            timestamp: log.created_at,
            type: log.type,
            severity: log.severity,
            teamId: log.team_id,
            teamName: log.Team?.name,
            username: log.relatedUser?.username,
            ip: log.ip_address,
            mac: log.mac_address,
            message: log.message,
            metadata: log.metadata_json,
            resolved: log.resolved,
            resolvedAt: log.resolved_at,
            resolvedBy: log.resolver?.username,
        })),
    };
}

/**
 * Résout un log de sécurité
 */
async function resolveSecurityLog(logId, adminUserId) {
    const log = await models.SecurityLog.findByPk(logId);
    if (!log) throw new NotFoundError('Log');

    await log.update({
        resolved: true,
        resolved_at: new Date(),
        resolved_by: adminUserId,
    });

    logger.audit(`Log sécurité résolu: ${logId}`, { adminUserId });

    return { success: true };
}

/**
 * Liste les logs d'audit
 */
async function listAuditLogs({ action, targetType, actorId, page = 1, limit = 50 }) {
    const where = {};
    if (action) where.action = action;
    if (targetType) where.target_type = targetType;
    if (actorId) where.actor_id = actorId;

    const { count, rows } = await models.AuditLog.findAndCountAll({
        where,
        include: [{
            model: models.User,
            as: 'actor',
            attributes: ['id', 'username'],
        }],
        order: [['created_at', 'DESC']],
        limit,
        offset: (page - 1) * limit,
    });

    return {
        total: count,
        page,
        limit,
        entries: rows.map(log => ({
            id: log.id,
            timestamp: log.created_at,
            actor: log.actor?.username,
            action: log.action,
            targetType: log.target_type,
            targetId: log.target_id,
            ip: log.ip_address,
            details: log.details_json,
        })),
    };
}

module.exports = {
    listSecurityLogs,
    resolveSecurityLog,
    listAuditLogs,
};