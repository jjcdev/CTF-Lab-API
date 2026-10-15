const logger = require('../lib/logger');

/**
 * Log toutes les requêtes HTTP entrantes
 */
function requestLogger(req, res, next) {
    const start = Date.now();
    const { method, originalUrl, ip } = req;
    const userAgent = req.get('user-agent') || '';

    // Log de la requête entrante
    logger.debug(`→ ${method} ${originalUrl}`, {
        ip,
        userAgent: userAgent.substring(0, 100),
    });

    // Log de la réponse sortante
    res.on('finish', () => {
        const duration = Date.now() - start;
        const { statusCode } = res;

        const meta = {
            method,
            url: originalUrl,
            status: statusCode,
            duration: `${duration}ms`,
            ip,
        };

        if (statusCode >= 500) {
            logger.error(`← ${method} ${originalUrl} ${statusCode}`, meta);
        } else if (statusCode >= 400) {
            logger.warn(`← ${method} ${originalUrl} ${statusCode}`, meta);
        } else {
            logger.info(`← ${method} ${originalUrl} ${statusCode}`, meta);
        }
    });

    next();
}

module.exports = requestLogger;