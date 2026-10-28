const express = require('express');
const router = express.Router();
const { body } = require('express-validator');

const { validate } = require('../../lib/validators');
const systemMessageService = require('../../services/systemMessageService');

router.get('/', async (req, res, next) => {
    try {
        res.json(await systemMessageService.getAllMessagesAdmin());
    } catch (err) {
        next(err);
    }
});

router.post('/', validate([
    body('title').trim().notEmpty(),
    body('message').trim().notEmpty(),
    body('severity').optional().isIn(['info', 'warning', 'error', 'success']),
    body('displayType').optional().isIn(['toast', 'banner', 'modal']),
    body('isDismissible').optional().isBoolean().toBoolean(),
    body('targetAudience').optional().trim(),
]), async (req, res, next) => {
    try {
        const message = await systemMessageService.createMessage({
            title: req.body.title,
            message: req.body.message,
            severity: req.body.severity,
            displayType: req.body.displayType,
            isDismissible: req.body.isDismissible,
            targetAudience: req.body.targetAudience,
            adminUserId: req.user.id,
        });
        res.status(201).json({ success: true, message: 'Message système créé.', systemMessage: message });
    } catch (err) {
        next(err);
    }
});

router.delete('/:id', async (req, res, next) => {
    try {
        await systemMessageService.deleteMessage(req.params.id, req.user.id);
        res.json({ success: true, message: 'Message supprimé.' });
    } catch (err) {
        next(err);
    }
});

module.exports = router;