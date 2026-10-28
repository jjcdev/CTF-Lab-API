const express = require('express');
const router = express.Router();
const multer = require('multer');
const { body } = require('express-validator');

const { validate } = require('../../lib/validators');
const challengeAdminService = require('../../services/challengeAdminService');
const flagAdminService = require('../../services/flagAdminService');

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 100 * 1024 * 1024 },
});

router.get('/', async (req, res, next) => {
    try {
        res.json(await challengeAdminService.listChallenges());
    } catch (err) {
        next(err);
    }
});

router.get('/:id', async (req, res, next) => {
    try {
        res.json(await challengeAdminService.getChallengeDetail(req.params.id));
    } catch (err) {
        next(err);
    }
});

router.get('/:id/preview', async (req, res, next) => {
    try {
        const result = await challengeAdminService.previewChallenge(req.params.id);
        res.set('Content-Type', 'text/html; charset=utf-8');
        res.send(result.html);
    } catch (err) {
        next(err);
    }
});

router.post('/', upload.fields([{ name: 'webArchive', maxCount: 1 }, { name: 'attachments', maxCount: 10 }]), async (req, res, next) => {
    try {
        let data;
        try {
            data = JSON.parse(req.body.data);
        } catch (err) {
            return res.status(400).json({ success: false, error: { code: 'INVALID_DATA', message: 'Champ data JSON invalide.' } });
        }

        const challenge = await challengeAdminService.createChallenge({
            data,
            webArchive: req.files?.webArchive?.[0],
            attachments: req.files?.attachments || [],
        });
        res.status(201).json({ success: true, message: 'Challenge créé.', challenge });
    } catch (err) {
        next(err);
    }
});

router.put('/:id', validate([
    body('title').optional().trim().notEmpty(),
    body('points').optional().isInt({ min: 0 }),
]), async (req, res, next) => {
    try {
        const challenge = await challengeAdminService.updateChallenge(req.params.id, req.body);
        res.json({ success: true, message: 'Challenge mis à jour.', challenge });
    } catch (err) {
        next(err);
    }
});

router.post('/:id/duplicate', async (req, res, next) => {
    try {
        const result = await challengeAdminService.duplicateChallenge(req.params.id);
        res.status(201).json({ success: true, message: 'Challenge dupliqué.', challenge: result });
    } catch (err) {
        next(err);
    }
});

router.post('/:id/publish', async (req, res, next) => {
    try {
        const result = await challengeAdminService.publishChallenge(req.params.id);
        res.json({ success: true, message: 'Challenge publié.', challenge: result });
    } catch (err) {
        next(err);
    }
});

router.post('/:id/unpublish', async (req, res, next) => {
    try {
        const result = await challengeAdminService.unpublishChallenge(req.params.id);
        res.json({ success: true, message: 'Challenge dépublié.', challenge: result });
    } catch (err) {
        next(err);
    }
});

router.delete('/:id', async (req, res, next) => {
    try {
        await challengeAdminService.deleteChallenge(req.params.id);
        res.json({ success: true, message: 'Challenge supprimé.' });
    } catch (err) {
        next(err);
    }
});

router.put('/reorder', validate([
    body('order').isArray({ min: 1 }),
]), async (req, res, next) => {
    try {
        await challengeAdminService.reorderChallenges(req.body.order);
        res.json({ success: true, message: 'Ordre mis à jour.' });
    } catch (err) {
        next(err);
    }
});

router.post('/:id/force-unlock', validate([
    body('teamId').trim().notEmpty(),
]), async (req, res, next) => {
    try {
        await challengeAdminService.forceUnlock(req.params.id, req.body.teamId, req.user.id);
        res.json({ success: true, message: 'Challenge débloqué pour l\'équipe.' });
    } catch (err) {
        next(err);
    }
});

router.post('/:id/reset-solves', async (req, res, next) => {
    try {
        await challengeAdminService.resetSolves(req.params.id);
        res.json({ success: true, message: 'Solves réinitialisés.' });
    } catch (err) {
        next(err);
    }
});

router.get('/:id/flags', async (req, res, next) => {
    try {
        res.json(await flagAdminService.listDynamicFlags(req.params.id));
    } catch (err) {
        next(err);
    }
});

router.post('/:id/regenerate-flag', validate([
    body('targetMode').isIn(['all', 'selected', 'single']),
    body('teamIds').optional().isArray(),
    body('teamId').optional().trim(),
    body('applyMode').optional().isIn(['live_update', 'restart_challenge']),
]), async (req, res, next) => {
    try {
        const result = await flagAdminService.regenerateFlags({
            challengeId: req.params.id,
            targetMode: req.body.targetMode,
            teamIds: req.body.teamIds,
            teamId: req.body.teamId,
            applyMode: req.body.applyMode || 'live_update',
            adminUserId: req.user.id,
        });
        res.json({ success: true, message: `${result.regeneratedCount} flag(s) régénéré(s).`, regeneration: result });
    } catch (err) {
        next(err);
    }
});

module.exports = router;