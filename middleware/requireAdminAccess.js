const config = require('../config');
const { ForbiddenAdminOnlyError } = require('../lib/errors');

function requireAdminAccess(req, res, next) {
    if (req.user && req.user.role === 'admin') {
        return next();
    }

    const providedKey = req.body?.adminKey || req.query?.adminKey;
    if (providedKey && providedKey === config.admin.masterKey) {
        req.user = { id: 'admin-legacy', role: 'admin', username: 'admin_via_key' };
        return next();
    }

    return next(new ForbiddenAdminOnlyError());
}

module.exports = requireAdminAccess;