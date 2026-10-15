const models = require('../models');
const logger = require('../lib/logger');

const notificationService = {
    /**
     * Crée une notification pour un utilisateur
     * Ne bloque jamais le flux principal si échec
     */
    async create({ userId, type, title, message, severity = 'info', payload = null }) {
        try {
            const notif = await models.Notification.create({
                user_id: userId,
                type,
                title,
                message,
                severity,
                payload_json: payload,
            });

            logger.debug(`Notification créée: ${type} → ${userId}`);
            return notif;
        } catch (err) {
            logger.error('Échec création notification', { type, userId, error: err.message });
            return null;
        }
    },

    async createMany(users = [], data) {
        return Promise.all(users.map(userId => this.create({ ...data, userId })));
    },
};

module.exports = notificationService;