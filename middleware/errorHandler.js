const logger = require('../lib/logger');
const { ValidationError: SequelizeValidationError } = require('sequelize');

/**
 * Middleware de gestion centralisée des erreurs.
 * Produit une réponse au format universel attendu par le frontend.
 */
function errorHandler(err, req, res, next) {
    // Éviter les doubles réponses
    if (res.headersSent) {
        return next(err);
    }

    // ============================================
    // 1. AppError (nos erreurs métier)
    // ============================================
    if (err instanceof Error && err.code && err.status) {
        const status = err.status;
        const severity = status >= 500 ? 'critical' : status >= 400 ? 'warning' : 'info';

        const response = {
            success: false,
            error: {
                code: err.code,
                title: err.title || getTitleFromCode(err.code),
                message: err.message,
                severity,
                displayType: getDisplayType(err.code, status),
                timestamp: new Date().toISOString(),
            },
        };

        if (err.details) response.error.details = err.details;
        if (err.retryAfterSeconds) {
            response.error.retryAfterSeconds = err.retryAfterSeconds;
            res.set('Retry-After', String(err.retryAfterSeconds));
        }

        // Log différencié selon la sévérité
        if (status >= 500) {
            logger.error(`Erreur ${status}: ${err.message}`, {
                code: err.code,
                path: req.originalUrl,
                stack: err.stack,
            });
        } else if (status >= 400) {
            logger.warn(err.message, { code: err.code, path: req.originalUrl });
        } else {
            logger.info(err.message, { code: err.code, path: req.originalUrl });
        }

        return res.status(status).json(response);
    }

    // ============================================
    // 2. Erreurs de validation Sequelize
    // ============================================
    if (err instanceof SequelizeValidationError || err.name === 'SequelizeValidationError') {
        const details = (err.errors || []).map(e => ({
            field: e.path,
            message: e.message,
            type: e.type,
        }));

        logger.warn('Erreur de validation Sequelize', {
            path: req.originalUrl,
            details,
        });

        return res.status(400).json({
            success: false,
            error: {
                code: 'VALIDATION_ERROR',
                title: 'Validation échouée',
                message: 'Les données fournies sont invalides.',
                severity: 'warning',
                displayType: 'toast',
                timestamp: new Date().toISOString(),
                details,
            },
        });
    }

    // ============================================
    // 3. Erreurs Multer (upload de fichiers)
    // ============================================
    if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
            success: false,
            error: {
                code: 'FILE_TOO_LARGE',
                title: 'Fichier trop volumineux',
                message: 'Le fichier dépasse la taille maximale autorisée.',
                severity: 'warning',
                displayType: 'toast',
                timestamp: new Date().toISOString(),
            },
        });
    }

    // ============================================
    // 4. Erreurs JSON malformé
    // ============================================
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
        return res.status(400).json({
            success: false,
            error: {
                code: 'INVALID_JSON',
                title: 'Données invalides',
                message: 'Le format JSON de la requête est incorrect.',
                severity: 'warning',
                displayType: 'toast',
                timestamp: new Date().toISOString(),
            },
        });
    }

    // ============================================
    // 5. Erreurs inattendues (fallback)
    // ============================================
    logger.error('Erreur interne non gérée', {
        error: err.message,
        stack: err.stack,
        path: req.originalUrl,
        method: req.method,
    });

    return res.status(500).json({
        success: false,
        error: {
            code: 'INTERNAL_ERROR',
            title: 'Erreur interne',
            message: process.env.NODE_ENV === 'production'
                ? 'Une erreur inattendue est survenue.'
                : err.message,
            severity: 'critical',
            displayType: 'modal',
            timestamp: new Date().toISOString(),
            ...(process.env.NODE_ENV !== 'production' && { details: { stack: err.stack } }),
        },
    });
}

/**
 * Middleware pour les routes non trouvées.
 */
function notFoundHandler(req, res) {
    res.status(404).json({
        success: false,
        error: {
            code: 'ROUTE_NOT_FOUND',
            title: 'Route introuvable',
            message: `La route ${req.method} ${req.originalUrl} n'existe pas.`,
            severity: 'info',
            displayType: 'toast',
            timestamp: new Date().toISOString(),
        },
    });
}

// ============================================
// HELPERS
// ============================================

function getTitleFromCode(code) {
    const titles = {
        NOT_FOUND: 'Ressource introuvable',
        VALIDATION_ERROR: 'Validation échouée',
        AUTH_INVALID_CREDENTIALS: 'Identifiants incorrects',
        AUTH_WEAK_PASSWORD: 'Mot de passe trop faible',
        AUTH_ACCOUNT_LOCKED: 'Compte verrouillé',
        AUTH_REFRESH_INVALID: 'Session compromise',
        USERNAME_TAKEN: 'Pseudo indisponible',
        EMAIL_TAKEN: 'Email déjà utilisé',
        REGISTRATION_CLOSED: 'Inscriptions fermées',
        MULTI_ACCOUNT_DETECTED: 'Compte multiple détecté',
        ALREADY_IN_TEAM: 'Déjà dans une équipe',
        TEAM_NAME_TAKEN: 'Nom d\'équipe indisponible',
        TEAM_FULL: 'Équipe complète',
        NOT_TEAM_MEMBER: 'Hors équipe',
        NOT_TEAM_CAPTAIN: 'Action capitaine',
        CAPTAIN_CANNOT_LEAVE: 'Transfert requis',
        FORBIDDEN_ADMIN_ONLY: 'Accès refusé',
        JOIN_REQUEST_ALREADY_DECIDED: 'Demande déjà traitée',
        JOIN_REQUEST_EXPIRED: 'Demande expirée',
        INVITATION_EXPIRED: 'Invitation expirée',
        CHALLENGE_LOCKED: 'Challenge verrouillé',
        HINT_LOCKED: 'Indice verrouillé',
        FLAG_INCORRECT: 'Flag incorrect',
        ATTEMPTS_EXHAUSTED: 'Tentatives épuisées',
        RATE_LIMITED: 'Rate-limit atteint',
        CTF_PAUSED: 'CTF en pause',
        CTF_FINISHED: 'CTF terminé',
        MAINTENANCE_MODE: 'Maintenance en cours',
        FILE_TOO_LARGE: 'Fichier trop volumineux',
        ZIP_SLIP_DETECTED: 'Archive suspecte',
        INTERNAL_ERROR: 'Erreur interne',
    };
    return titles[code] || 'Erreur';
}

function getDisplayType(code, status) {
    // Les erreurs critiques → modale
    if (status >= 500) return 'modal';
    // Les erreurs d'auth critiques → modale
    if (['AUTH_ACCOUNT_LOCKED', 'AUTH_REFRESH_INVALID', 'MULTI_ACCOUNT_DETECTED', 'CAPTAIN_CANNOT_LEAVE'].includes(code)) {
        return 'modal';
    }
    // Le reste → toast (non bloquant)
    return 'toast';
}

module.exports = { errorHandler, notFoundHandler };