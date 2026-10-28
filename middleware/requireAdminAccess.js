const config = require('../config');
const logger = require('../lib/logger');
const { ForbiddenAdminOnlyError } = require('../lib/errors');
const crypto = require('crypto');

function safeCompare(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string') return false;
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

function requireAdminAccess(req, res, next) {
    try {
        if (!req.user) throw new ForbiddenAdminOnlyError();

        if (req.user.role === 'admin') return next();

        const adminKey = req.headers['x-admin-key'];
        const masterKey = config.admin?.masterKey || process.env.ADMIN_MASTER_KEY;

        if (adminKey && masterKey && safeCompare(adminKey, masterKey)) {
            req.user = { ...req.user, role: 'admin', viaAdminKey: true };
            return next();
        }

        logger.security('Tentative accès admin refusée', {
            userId: req.user?.id,
            ip: req.ip,
            path: req.originalUrl
        });

        throw new ForbiddenAdminOnlyError();
    } catch (err) {
        next(err);
    }
}

module.exports = requireAdminAccess;