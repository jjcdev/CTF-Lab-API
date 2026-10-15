const express = require('express');
const router = express.Router();
const { body } = require('express-validator');

const { validate } = require('../../lib/validators');
const containerService = require('../../services/containerService');

router.get('/', async (req, res, next) => {
    try {
        res.json(await containerService.listContainers());
    } catch (err) { next(err); }
});

router.post(
    '/reset-terminal',
    validate([
        body('teamId').trim().notEmpty(),
    ]),
    async (req, res, next) => {
        try {
            const result = await containerService.resetTerminal(req.body.teamId, req.user.id);
            res.json({ success: true, ...result });
        } catch (err) { next(err); }
    }
);

module.exports = router;