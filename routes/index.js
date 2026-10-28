/**
 * Montage central de toutes les routes de l'API
 * Préfixe global : /api/v1
 */

const authRoutes = require('./auth');
const userRoutes = require('./users');
const membershipRoutes = require('./membership'); // DOIT être avant teamRoutes
const teamRoutes = require('./teams');
const challengeRoutes = require('./challenges');
const scoreboardRoutes = require('./scoreboard');
const systemRoutes = require('./system');
const adminRoutes = require('./admin');

function mountRoutes(app) {
    // 1. ROUTES PUBLIQUES & AUTH
    app.use('/api/v1/auth', authRoutes);
    app.use('/api/v1/system', systemRoutes);

    // 2. ROUTES UTILISATEUR
    app.use('/api/v1/users', userRoutes);

    // 3. ROUTES ÉQUIPES (L'ordre est CRUCIAL : membership avant teams)
    app.use('/api/v1/teams', membershipRoutes);
    app.use('/api/v1/teams', teamRoutes);

    // 4. ROUTES CHALLENGES & SCOREBOARD
    app.use('/api/v1/challenges', challengeRoutes);
    app.use('/api/v1/scoreboard', scoreboardRoutes);

    // 5. ROUTES ADMIN (protégées par requireAdminAccess)
    app.use('/api/v1/admin', adminRoutes);

    const logger = require('../lib/logger');
    logger.info('✓ Toutes les routes montées sous /api/v1');
}

module.exports = mountRoutes;