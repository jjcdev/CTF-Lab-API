const models = require('../models');
const { generateId, PREFIXES } = require('../lib/ids');
const logger = require('../lib/logger');

async function create({ userId, type, title, message, severity = 'info', payload = null }) {
    if (!userId || typeof userId !== 'string') {
        logger.warn('Notification ignorée: userId invalide', { type, title, userId });
        return null;
    }

    try {
        const notification = await models.Notification.create({
            id: generateId(PREFIXES.NOTIFICATION),
            user_id: userId,
            type,
            title,
            message,
            severity,
            payload_json: payload ? JSON.stringify(payload) : null,
            is_read: false,
        });
        return notification;
    } catch (err) {
        logger.error('Échec création notification', { error: err.message, userId, type });
        return null;
    }
}

async function getForUser(userId, { page = 1, limit = 50, isRead = null } = {}) {
    const where = { user_id: userId };
    if (isRead !== null && isRead !== undefined) where.is_read = isRead;

    const { count, rows } = await models.Notification.findAndCountAll({
        where,
        order: [['created_at', 'DESC']],
        limit,
        offset: (page - 1) * limit,
    });

    return {
        total: count,
        page,
        limit,
        notifications: rows.map(n => ({
            id: n.id,
            type: n.type,
            title: n.title,
            message: n.message,
            severity: n.severity,
            payload: n.payload_json,
            isRead: n.is_read,
            readAt: n.read_at,
            createdAt: n.created_at,
        })),
    };
}

async function markAsRead(userId, notificationId) {
    const notification = await models.Notification.findOne({ where: { id: notificationId, user_id: userId } });
    if (!notification) return null;
    await notification.update({ is_read: true, read_at: new Date() });
    return notification;
}

async function markAllAsRead(userId) {
    const [count] = await models.Notification.update(
        { is_read: true, read_at: new Date() },
        { where: { user_id: userId, is_read: false } }
    );
    return { updated: count };
}

async function getUnreadCount(userId) {
    return models.Notification.count({ where: { user_id: userId, is_read: false } });
}

module.exports = { create, getForUser, markAsRead, markAllAsRead, getUnreadCount };