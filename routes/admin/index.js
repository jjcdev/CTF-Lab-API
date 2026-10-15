const express = require('express');
const router = express.Router();

const requireAdminAccess = require('../../middleware/requireAdminAccess');

// Import des sous-routers
const databaseRoutes = require('./database');
const settingsRoutes = require('./settings');
const challengesRoutes = require('./challenges');
const usersRoutes = require('./users');
const teamsRoutes = require('./teams');
const networkRoutes = require('./network');
const securityRoutes = require('./security');
const containersRoutes = require('./containers');
const dashboardRoutes = require('./dashboard');
const exportRoutes = require('./export');
const messagesRoutes = require('./messages');
const sitesRoutes = require('./sites');
const siteTemplatesRoutes = require('./siteTemplates');

// ============================================
// PROTECTION GLOBALE DES ROUTES ADMIN
// ============================================
// Vérifie le JWT admin OU l'adminKey dans req.body/req.query
router.use(requireAdminAccess);

// ============================================
// MONTAGE DES SOUS-ROUTES
// ============================================
router.use('/database', databaseRoutes);
router.use('/settings', settingsRoutes);
router.use('/challenges', challengesRoutes);
router.use('/users', usersRoutes);
router.use('/teams', teamsRoutes);
router.use('/network', networkRoutes);
router.use('/security', securityRoutes);
router.use('/containers', containersRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/export', exportRoutes);
router.use('/system/messages', messagesRoutes);
router.use('/sites', sitesRoutes);
router.use('/site-templates', siteTemplatesRoutes);

module.exports = router;