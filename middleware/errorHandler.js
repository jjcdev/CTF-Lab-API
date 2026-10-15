const { AppError } = require('../lib/errors');
const logger = require('../lib/logger');
const config = require('../config');

/**
 * Gestionnaire d'erreurs global
 * Doit être le dernier middleware enregistré
 */
function errorHandler(err, req, res, next) {
    // Si c'est une AppError, on renvoie le format universel
    if (err instanceof AppError) {
        // Log selon la sévérité
        if (err.severity === 'critical') {
            logger.error(err.message, {
                code: err.code,
                stack: err.stack,
                path: req.path,
                method: req.method,
            });
        } else if (err.severity === 'error') {
            logger.error(err.message, {
                code: err.code,
                path: req.path,
            });
        } else {
            logger.warn(err.message, {
                code: err.code,
                path: req.path,
            });
        }

        return res.status(err.statusCode).json(err.toJSON());
    }

    // Erreurs Multer (uploads)
    if (err.code === 'LIMIT_FILE_SIZE') {
        const error = new AppError({
            code: 'FILE_TOO_LARGE',
            title: 'Fichier trop volumineux',
            message: `La taille maximale autorisée est ${config.uploads.maxSizeMb} MB.`,
            statusCode: 413,
            severity: 'warning',
            displayType: 'toast',
        });
        return res.status(error.statusCode).json(error.toJSON());
    }

    // Erreurs JSON malformé
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
        const error = new AppError({
            code: 'INVALID_JSON',
            title: 'JSON invalide',
            message: 'Le corps de la requête n\'est pas un JSON valide.',
            statusCode: 400,
            severity: 'warning',
            displayType: 'toast',
        });
        return res.status(error.statusCode).json(error.toJSON());
    }

    // Erreurs non gérées
    logger.error('Erreur non gérée', {
        message: err.message,
        stack: err.stack,
        path: req.path,
        method: req.method,
    });

    const error = new AppError({
        code: 'INTERNAL_ERROR',
        title: 'Erreur interne',
        message: config.nodeEnv === 'production'
            ? 'Une erreur interne est survenue.'
            : err.message,
        statusCode: 500,
        severity: 'critical',
        displayType: 'modal',
        details: config.nodeEnv === 'development' ? { stack: err.stack } : undefined,
    });

    res.status(error.statusCode).json(error.toJSON());
}

/**
 * Gestionnaire 404
 */
function notFoundHandler(req, res) {
    const error = new AppError({
        code: 'ROUTE_NOT_FOUND',
        title: 'Route introuvable',
        message: `La route ${req.method} ${req.path} n'existe pas.`,
        statusCode: 404,
        severity: 'info',
        displayType: 'toast',
    });

    res.status(error.statusCode).json(error.toJSON());
}

module.exports = { errorHandler, notFoundHandler };