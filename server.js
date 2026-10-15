const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const fs = require('fs');
const path = require('path');

const config = require('./config');
const logger = require('./lib/logger');
const requestLogger = require('./middleware/requestLogger'); // Assurez-vous que ce fichier existe ou retirez-le si non fourni ici
const { globalLimiter } = require('./middleware/rateLimiter');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');
const { initDatabase, syncDatabase, closeDatabase, checkDatabaseHealth } = require('./config/database');
const { initRedis, closeRedis, checkRedisHealth } = require('./config/redis');
const mountRoutes = require('./routes');

const requiredDirs = [config.paths.data, config.paths.logs, config.paths.run, config.uploads.dir, config.uploads.avatarsDir, config.uploads.logosDir, config.uploads.submissionsDir, config.uploads.sitesDir, config.uploads.challengesDir];
requiredDirs.forEach(dir => { if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true }); });

const app = express();
app.locals.ctfState = config.ctf.defaultState;
app.locals.maintenanceUntil = null;

app.use(helmet({
    contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'", "'unsafe-inline'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:', 'blob:'], connectSrc: ["'self'", 'ws:', 'wss:'], fontSrc: ["'self'"], objectSrc: ["'none'"], mediaSrc: ["'self'"], frameSrc: ["'self'"] } },
    crossOriginEmbedderPolicy: false,
}));

app.use(cors({
    origin: (origin, callback) => {
        if (!origin || config.nodeEnv === 'development') return callback(null, true);
        if (origin.endsWith('.ctf.local') || origin === 'http://ctf.local') return callback(null, true);
        callback(new Error('Origine non autorisée par CORS'));
    },
    credentials: true, methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CTF-Token', 'X-Admin-Key', 'X-Team-ID'],
    exposedHeaders: ['X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset'],
}));

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(globalLimiter);
// app.use(requestLogger); // Décommentez si vous créez le fichier requestLogger.js

app.use('/uploads', express.static(config.uploads.dir, { maxAge: '1d', etag: true }));

app.get('/api/v1/health', async (req, res) => {
    const [dbStatus, redisStatus] = await Promise.all([checkDatabaseHealth(), checkRedisHealth()]);
    res.json({
        status: dbStatus === 'up' && redisStatus === 'up' ? 'operational' : 'degraded',
        platformName: 'CTF-AirGapped',
        ctfState: app.locals.ctfState,
        uptime: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
        services: { database: dbStatus, redis: redisStatus, docker: 'unknown', websocket: 'unknown', scoreboard: 'unknown' },
    });
});

mountRoutes(app);

app.use(notFoundHandler);
app.use(errorHandler);

let server;

(async () => {
    try {
        initDatabase();
        await syncDatabase(false);
        logger.info('✓ Base de données initialisée');
        await initRedis();
        logger.info('✓ Redis initialisé');

        server = app.listen(config.port, config.host, () => {
            logger.info(`🚀 Serveur CTF démarré sur http://${config.host}:${config.port}`);
            logger.info(`Environnement: ${config.nodeEnv}`);
            logger.info(`État CTF: ${config.ctf.defaultState}`);
        });
    } catch (err) {
        logger.error('Échec démarrage', { error: err.message, stack: err.stack });
        process.exit(1);
    }
})();

let isShuttingDown = false;
async function gracefulShutdown(signal) {
    if (isShuttingDown) return;
    isShuttingDown = true;
    logger.info(`Signal ${signal} reçu. Arrêt en cours...`);

    if (server) {
        server.close(async () => {
            logger.info('Serveur HTTP fermé');
            try {
                await closeDatabase();
                await closeRedis();
                logger.info('Connexions fermées. Au revoir !');
                process.exit(0);
            } catch (err) {
                logger.error('Erreur arrêt', { error: err.message });
                process.exit(1);
            }
        });
    }
    setTimeout(() => { logger.error('Timeout arrêt forcé'); process.exit(1); }, 10000);
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('unhandledRejection', (reason) => { logger.error('Unhandled Rejection', { reason: String(reason) }); });
process.on('uncaughtException', (err) => { logger.error('Uncaught Exception', { error: err.message, stack: err.stack }); gracefulShutdown('uncaughtException'); });

module.exports = app;