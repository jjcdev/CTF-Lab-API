const express = require('express');
const router = express.Router();
const { authenticateOptional } = require('../middleware/authenticate');
const systemMessageService = require('../services/systemMessageService');
const healthServices = require('../services/healthServices');

router.get('/messages', authenticateOptional, async (req, res, next) => {
    try {
        const messages = await systemMessageService.getMessagesForContext(req.user);
        res.json({ success: true, systemStatus: 'operational', messages });
    } catch (err) {
        next(err);
    }
});

router.get('/health', async (req, res, next) => {
    try {
        const health = await healthServices.checkAllServices();
        res.status(health.status === 'operational' ? 200 : 503).json({
            status: health.status,
            platformName: 'CTF-Lab',
            timestamp: new Date().toISOString(),
            services: health.services,
        });
    } catch (err) {
        next(err);
    }
});

module.exports = router;