const express = require('express');
const router = express.Router();
const { body } = require('express-validator');

const { validate } = require('../../lib/validators');
const networkService = require('../../services/networkService');

router.get('/map', async (req, res, next) => {
    try {
        res.json(await networkService.getNetworkMap());
    } catch (err) { next(err); }
});

router.get('/banned', async (req, res, next) => {
    try {
        res.json(await require('../../services/networkService').listBannedMacs());
    } catch (err) {
        next(err);
    }
});

router.post(
    '/ban',
    validate([
        body('macAddress').trim().notEmpty(),
        body('reason').optional().trim(),
    ]),
    async (req, res, next) => {
        try {
            const result = await networkService.banMac(req.body.macAddress, req.body.reason, req.user.id);
            res.json({ success: true, ban: result });
        } catch (err) { next(err); }
    }
);

router.post(
    '/unban',
    validate([
        body('macAddress').trim().notEmpty(),
    ]),
    async (req, res, next) => {
        try {
            await networkService.unbanMac(req.body.macAddress, req.user.id);
            res.json({ success: true, message: 'MAC débannie.' });
        } catch (err) { next(err); }
    }
);

module.exports = router;