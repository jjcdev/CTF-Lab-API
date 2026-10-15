const models = require('../models');
const logger = require('../lib/logger');
const { generateId, PREFIXES } = require('../lib/ids');
const { NotFoundError } = require('../lib/errors');

/**
 * Liste les messages système (admin)
 */
async function listMessages() {
    const messages = await models.SystemMessage.findAll({
        include: [{
            model: models.User,
            as: 'creator',
            attributes: ['username'],
        }],
        order: [['created_at', 'DESC']],
    });

    return messages.map(m => ({
        id: m.id,
        title: m.title,
        message: m.message,
        severity: m.severity,
        displayType: m.display_type,
        isDismissible: m.is_dismissible,
        targetAudience: m.target_audience,
        createdBy: m.creator?.username,
        createdAt: m.created_at,
    }));
}

/**
 * Crée un message système
 */
async function createMessage({ title, message, severity, displayType, isDismissible, targetAudience, adminUserId }) {
    const msg = await models.SystemMessage.create({
        id: generateId(PREFIXES.SYSTEM_MESSAGE),
        title,
        message,
        severity: severity || 'info',
        display_type: displayType || 'toast',
        is_dismissible: isDismissible !== false,
        target_audience: targetAudience || 'all',
        created_by: adminUserId,
    });

    logger.audit(`Message système créé: ${msg.id}`, { adminUserId });

    return {
        id: msg.id,
        title: msg.title,
        createdAt: msg.created_at,
    };
}

/**
 * Supprime un message système
 */
async function deleteMessage(messageId, adminUserId) {
    const msg = await models.SystemMessage.findByPk(messageId);
    if (!msg) throw new NotFoundError('Message');

    await msg.destroy();

    logger.audit(`Message système supprimé: ${messageId}`, { adminUserId });

    return { success: true };
}

module.exports = {
    listMessages,
    createMessage,
    deleteMessage,
};