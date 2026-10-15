const config = require('../config');
const {
    CtfPausedError,
    CtfFinishedError,
    MaintenanceModeError,
} = require('../lib/errors');

// Liste blanche des routes qui ne sont pas affectées par l'état du CTF
const WHITELIST = [
    '/api/v1/health',
    '/api/v1/auth/login',
    '/api/v1/auth/register',
    '/api/v1/auth/refresh',
    '/api/v1/system/messages',
];

/**
 * Middleware qui vérifie l'état du CTF
 * Doit être placé APRÈS l'authentification pour les routes protégées
 */
function checkCtfState(req, res, next) {
    // Routes en liste blanche
    if (WHITELIST.some(path => req.path.startsWith(path))) {
        return next();
    }

    // Admin toujours autorisé
    if (req.user && req.user.role === 'admin') {
        return next();
    }

    // Récupération de l'état du CTF (sera injecté depuis la BDD dans Module 1)
    // Pour l'instant, on utilise la config par défaut
    const ctfState = req.app.locals.ctfState || config.ctf.defaultState;
    const maintenanceUntil = req.app.locals.maintenanceUntil;

    // Vérification maintenance
    if (maintenanceUntil && Date.now() < maintenanceUntil) {
        const remainingSeconds = Math.ceil((maintenanceUntil - Date.now()) / 1000);
        return next(new MaintenanceModeError(
            `Maintenance en cours. Retour dans ${remainingSeconds} secondes.`
        ));
    }

    // Vérification état CTF
    switch (ctfState) {
        case 'paused':
            return next(new CtfPausedError());
        case 'finished':
            return next(new CtfFinishedError());
        case 'running':
        default:
            return next();
    }
}

module.exports = checkCtfState;