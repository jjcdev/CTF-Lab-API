require('dotenv').config();
const path = require('path');

const config = {
    // Serveur
    port: parseInt(process.env.PORT, 10) || 3000,
    nodeEnv: process.env.NODE_ENV || 'development',
    host: process.env.HOST || '0.0.0.0',

    // Base de données
    db: {
        path: process.env.DB_PATH || './data/ctf.db',
    },

    // Redis
    redis: {
        url: process.env.REDIS_URL || 'redis://localhost:6379',
    },

    // JWT
    jwt: {
        accessSecret: process.env.JWT_ACCESS_SECRET || 'dev_access_secret',
        refreshSecret: process.env.JWT_REFRESH_SECRET || 'dev_refresh_secret',
        accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
        refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
    },

    // Sécurité
    security: {
        bcryptRounds: parseInt(process.env.BCRYPT_ROUNDS, 10) || 12,
        rateLimitWindowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 60000,
        rateLimitMax: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS, 10) || 100,
    },

    // Uploads
    uploads: {
        maxSizeMb: parseInt(process.env.UPLOAD_MAX_SIZE_MB, 10) || 50,
        dir: process.env.UPLOAD_DIR || './uploads',
        avatarsDir: path.join(process.env.UPLOAD_DIR || './uploads', 'avatars'),
        logosDir: path.join(process.env.UPLOAD_DIR || './uploads', 'logos'),
        submissionsDir: path.join(process.env.UPLOAD_DIR || './uploads', 'submissions'),
        sitesDir: path.join(process.env.UPLOAD_DIR || './uploads', 'sites'),
    },

    // Logs
    logs: {
        level: process.env.LOG_LEVEL || 'info',
        dir: process.env.LOG_DIR || './logs',
    },

    // CTF
    ctf: {
        defaultState: process.env.CTF_DEFAULT_STATE || 'paused',
        defaultMaxMembersPerTeam: parseInt(process.env.CTF_DEFAULT_MAX_MEMBERS_PER_TEAM, 10) || 4,
        defaultRateLimitSeconds: parseInt(process.env.CTF_DEFAULT_RATE_LIMIT_SECONDS, 10) || 15,
    },

    // Admin initial
        admin: {
        username: process.env.ADMIN_USERNAME || 'admin',
        password: process.env.ADMIN_PASSWORD || 'Admin123!',
        email: process.env.ADMIN_EMAIL || 'admin@ctf.local',
        masterKey: process.env.ADMIN_MASTER_KEY || 'MasterAdminKey2026!',
    },

    // Chemins
    paths: {
        root: path.resolve(__dirname, '..'),
        data: path.resolve(__dirname, '..', 'data'),
        logs: path.resolve(__dirname, '..', 'logs'),
        run: path.resolve(__dirname, '..', 'run'),
        uploads: path.resolve(__dirname, '..', 'uploads'),
    },
};

// Validation des secrets en production
if (config.nodeEnv === 'production') {
    if (config.jwt.accessSecret === 'dev_access_secret') {
        throw new Error('JWT_ACCESS_SECRET doit être défini en production');
    }
    if (config.jwt.refreshSecret === 'dev_refresh_secret') {
        throw new Error('JWT_REFRESH_SECRET doit être défini en production');
    }
}

module.exports = config;