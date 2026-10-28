const { Op } = require('sequelize');
const models = require('../models');
const { generateId, PREFIXES } = require('../lib/ids');
const logger = require('../lib/logger');
const { NotFoundError } = require('../lib/errors');

async function getActiveMessages() {
    const messages = await models.SystemMessage.findAll({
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
        createdAt: m.created_at,
    }));
}

async function getMessagesForContext(user) {
    const all = await getActiveMessages();
    if (!user) {
        return all.filter(m => m.targetAudience === 'all');
    }
    return all.filter(m => {
        if (m.targetAudience === 'all') return true;
        if (m.targetAudience === `team:${user.teamId}`) return true;
        if (m.targetAudience === `user:${user.id}`) return true;
        return false;
    });
}

async function getAllMessagesAdmin() {
    const messages = await models.SystemMessage.findAll({
        include: [{ model: models.User, as: 'creator', attributes: ['id', 'username'] }],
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
        creatorUsername: m.creator?.username || 'Système',
        createdAt: m.created_at,
    }));
}

async function createMessage({ title, message, severity, displayType, isDismissible, targetAudience, adminUserId }) {
    const msgId = generateId(PREFIXES.SYSTEM_MESSAGE);
    const newMessage = await models.SystemMessage.create({
        id: msgId,
        title,
        message,
        severity: severity || 'info',
        display_type: displayType || 'banner',
        is_dismissible: isDismissible !== false,
        target_audience: targetAudience || 'all',
        created_by: adminUserId,
    });
    logger.audit(`Message système créé: ${title}`, { adminUserId, msgId });
    return newMessage;
}

async function deleteMessage(messageId, adminUserId) {
    const msg = await models.SystemMessage.findByPk(messageId);
    if (!msg) throw new NotFoundError('Message');
    await msg.destroy();
    logger.audit(`Message système supprimé: ${messageId}`, { adminUserId });
    return { success: true };
}

module.exports = { getActiveMessages, getMessagesForContext, getAllMessagesAdmin, createMessage, deleteMessage };