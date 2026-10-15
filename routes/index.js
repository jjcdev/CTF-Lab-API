/**
 * Montage central de toutes les routes de l'API
 * Préfixe global : /api/v1
 */

const authRoutes = require('./auth');
const userRoutes = require('./users');
const teamRoutes = require('./teams');
const challengeRoutes = require('./challenges');
const scoreboardRoutes = require('./scoreboard');
const systemRoutes = require('./system');
const adminRoutes = require('./admin');

function mountRoutes(app) {
    // ============================================
    // ROUTES PUBLIQUES
    // ============================================
    app.use('/api/v1/auth', authRoutes);

    // ============================================
    // ROUTES SYSTÈME (publiques + admin)
    // ============================================
    app.use('/api/v1/system', systemRoutes);

    // ============================================
    // ROUTES UTILISATEUR (authentifiées)
    // ============================================
    app.use('/api/v1/users', userRoutes);

    // ============================================
    // ROUTES ÉQUIPES
    // ============================================
    app.use('/api/v1/teams', teamRoutes);

    // ============================================
    // ROUTES CHALLENGES
    // ============================================
    app.use('/api/v1/challenges', challengeRoutes);

    // ============================================
    // ROUTES SCOREBOARD
    // ============================================
    app.use('/api/v1/scoreboard', scoreboardRoutes);

    // ============================================
    // ROUTES ADMIN (protégées par adminKey + JWT)
    // ============================================
    app.use('/api/v1/admin', adminRoutes);
    app.use('/api/v1/teams', teamRoutes);
    // Log du montage
    const logger = require('../lib/logger');
    logger.info('✓ Toutes les routes montées sous /api/v1');
}

module.exports = mountRoutes;