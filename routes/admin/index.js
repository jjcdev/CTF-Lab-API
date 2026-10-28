const express = require('express');
const router = express.Router();

const { authenticate } = require('../../middleware/authenticate');
router.use(authenticate);

const requireAdminAccess = require('../../middleware/requireAdminAccess');
router.use(requireAdminAccess);

const osintRoutes = require('./osint');
const databaseRoutes = require('./database');
const settingsRoutes = require('./settings');
const challengesRoutes = require('./challenges');
const usersRoutes = require('./users');
const teamsRoutes = require('./teams');
const networkRoutes = require('./network');
const networksRoutes = require('./networks');
const securityRoutes = require('./security');
const containersRoutes = require('./containers');
const dashboardRoutes = require('./dashboard');
const exportRoutes = require('./export');
const messagesRoutes = require('./messages');
const sitesRoutes = require('./sites');
const siteTemplatesRoutes = require('./siteTemplates');

router.use('/osint', osintRoutes);
router.use('/database', databaseRoutes);
router.use('/settings', settingsRoutes);
router.use('/challenges', challengesRoutes);
router.use('/users', usersRoutes);
router.use('/teams', teamsRoutes);
router.use('/network', networkRoutes);
router.use('/networks', networksRoutes);
router.use('/security', securityRoutes);
router.use('/containers', containersRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/export', exportRoutes);
router.use('/system/messages', messagesRoutes);
router.use('/sites', sitesRoutes);
router.use('/site-templates', siteTemplatesRoutes);

module.exports = router;