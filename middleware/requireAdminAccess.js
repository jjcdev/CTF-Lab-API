const config = require('../config');
const { ForbiddenAdminOnlyError } = require('../lib/errors');

/**
 * Vérifie l'accès admin via JWT (recommandé) OU via adminKey (conformité doc v3.0)
 */
function requireAdminAccess(req, res, next) {
    // 1. Vérification JWT (Sécurisé)
    if (req.user && req.user.role === 'admin') {
        return next();
    }

    // 2. Fallback adminKey (Conformité stricte avec la doc v3.0)
    const providedKey = req.body?.adminKey || req.query?.adminKey;
    if (providedKey && providedKey === config.admin.masterKey) {
        // Injection d'un contexte utilisateur pour les logs d'audit
        req.user = { id: 'admin-legacy', role: 'admin', username: 'admin_via_key' };
        return next();
    }

    return next(new ForbiddenAdminOnlyError());
}

module.exports = requireAdminAccess;