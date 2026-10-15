const express = require('express');
const router = express.Router();
const multer = require('multer');
const { body } = require('express-validator');

const { validate } = require('../../lib/validators');
const challengeAdminService = require('../../services/challengeAdminService');
const flagAdminService = require('../../services/flagAdminService');
const logger = require('../../lib/logger');

// Multer pour multipart (data JSON + webArchive ZIP + attachments)
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 100 * 1024 * 1024 }, // 100 MB max
});

// =====================================================================
// GET /admin/challenges
// =====================================================================
router.get('/', async (req, res, next) => {
    try {
        res.json(await challengeAdminService.listChallenges());
    } catch (err) { next(err); }
});

// =====================================================================
// GET /admin/challenges/:id
// =====================================================================
router.get('/:id', async (req, res, next) => {
    try {
        res.json(await challengeAdminService.getChallengeDetail(req.params.id));
    } catch (err) { next(err); }
});

// =====================================================================
// GET /admin/challenges/:id/preview
// =====================================================================
router.get('/:id/preview', async (req, res, next) => {
    try {
        const result = await challengeAdminService.previewChallenge(req.params.id);
        res.set('Content-Type', 'text/html; charset=utf-8');
        res.send(result.html);
    } catch (err) { next(err); }
});

// =====================================================================
// POST /admin/challenges (multipart)
// =====================================================================
router.post(
    '/',
    upload.fields([
        { name: 'webArchive', maxCount: 1 },
        { name: 'attachments', maxCount: 10 },
    ]),
    async (req, res, next) => {
        try {
            // Parser le champ data (JSON string)
            let data;
            try {
                data = JSON.parse(req.body.data);
            } catch (err) {
                return res.status(400).json({
                    success: false,
                    error: { code: 'INVALID_DATA', message: 'Champ data JSON invalide.' },
                });
            }

            const webArchive = req.files?.webArchive?.[0];
            const attachments = req.files?.attachments || [];

            const challenge = await challengeAdminService.createChallenge({
                data,
                webArchive,
                attachments,
            });

            res.status(201).json({
                success: true,
                message: 'Challenge créé.',
                challenge,
            });
        } catch (err) { next(err); }
    }
);

// =====================================================================
// PUT /admin/challenges/:id
// =====================================================================
router.put(
    '/:id',
    validate([
        body('title').optional().trim().notEmpty(),
        body('points').optional().isInt({ min: 0 }),
    ]),
    async (req, res, next) => {
        try {
            const challenge = await challengeAdminService.updateChallenge(req.params.id, req.body);

            res.json({
                success: true,
                message: 'Challenge mis à jour.',
                challenge,
            });
        } catch (err) { next(err); }
    }
);

// =====================================================================
// POST /admin/challenges/:id/duplicate
// =====================================================================
router.post('/:id/duplicate', async (req, res, next) => {
    try {
        const result = await challengeAdminService.duplicateChallenge(req.params.id);

        res.status(201).json({
            success: true,
            message: 'Challenge dupliqué.',
            challenge: result,
        });
    } catch (err) { next(err); }
});

// =====================================================================
// POST /admin/challenges/:id/publish
// =====================================================================
router.post('/:id/publish', async (req, res, next) => {
    try {
        const result = await challengeAdminService.publishChallenge(req.params.id);

        res.json({
            success: true,
            message: 'Challenge publié.',
            challenge: result,
        });
    } catch (err) { next(err); }
});

// =====================================================================
// POST /admin/challenges/:id/unpublish
// =====================================================================
router.post('/:id/unpublish', async (req, res, next) => {
    try {
        const result = await challengeAdminService.unpublishChallenge(req.params.id);

        res.json({
            success: true,
            message: 'Challenge dépublié.',
            challenge: result,
        });
    } catch (err) { next(err); }
});

// =====================================================================
// DELETE /admin/challenges/:id
// =====================================================================
router.delete('/:id', async (req, res, next) => {
    try {
        await challengeAdminService.deleteChallenge(req.params.id);

        res.json({
            success: true,
            message: 'Challenge supprimé.',
        });
    } catch (err) { next(err); }
});

// =====================================================================
// PUT /admin/challenges/reorder
// =====================================================================
router.put(
    '/reorder',
    validate([
        body('order').isArray({ min: 1 }),
    ]),
    async (req, res, next) => {
        try {
            await challengeAdminService.reorderChallenges(req.body.order);

            res.json({
                success: true,
                message: 'Ordre mis à jour.',
            });
        } catch (err) { next(err); }
    }
);

// =====================================================================
// POST /admin/challenges/:id/force-unlock
// =====================================================================
router.post(
    '/:id/force-unlock',
    validate([
        body('teamId').trim().notEmpty(),
    ]),
    async (req, res, next) => {
        try {
            await challengeAdminService.forceUnlock(req.params.id, req.body.teamId);

            res.json({
                success: true,
                message: 'Challenge débloqué pour l\'équipe.',
            });
        } catch (err) { next(err); }
    }
);

// =====================================================================
// POST /admin/challenges/:id/reset-solves
// =====================================================================
router.post('/:id/reset-solves', async (req, res, next) => {
    try {
        await challengeAdminService.resetSolves(req.params.id);

        res.json({
            success: true,
            message: 'Solves réinitialisés.',
        });
    } catch (err) { next(err); }
});

// =====================================================================
// GET /admin/challenges/:id/flags (flags dynamiques)
// =====================================================================
router.get('/:id/flags', async (req, res, next) => {
    try {
        res.json(await flagAdminService.listDynamicFlags(req.params.id));
    } catch (err) { next(err); }
});

// =====================================================================
// POST /admin/challenges/:id/regenerate-flag
// =====================================================================
router.post(
    '/:id/regenerate-flag',
    validate([
        body('targetMode').isIn(['all', 'selected', 'single']),
        body('teamIds').optional().isArray(),
        body('teamId').optional().trim(),
        body('applyMode').optional().isIn(['live_update', 'restart_challenge']),
    ]),
    async (req, res, next) => {
        try {
            const result = await flagAdminService.regenerateFlags({
                challengeId: req.params.id,
                targetMode: req.body.targetMode,
                teamIds: req.body.teamIds,
                teamId: req.body.teamId,
                applyMode: req.body.applyMode || 'live_update',
                adminUserId: req.user.id,
            });

            res.json({
                success: true,
                message: `${result.regeneratedCount} flag(s) régénéré(s).`,
                regeneration: result,
            });
        } catch (err) { next(err); }
    }
);

// =====================================================================
// GET /challenges/:id/files/:fileId — Télécharger un attachment
// =====================================================================
router.get('/:id/files/:fileId', async (req, res, next) => {
    try {
        const models = require('../models');
        const config = require('../config');
        
        const attachment = await models.ChallengeAttachment.findOne({
            where: {
                id: req.params.fileId,
                challenge_id: req.params.id,
            },
        });

        if (!attachment) {
            return res.status(404).json({
                success: false,
                error: { code: 'NOT_FOUND', message: 'Fichier introuvable.' },
            });
        }

        // Vérifier accès (challenge doit être unlocked pour l'équipe)
        const challengeService = require('../services/challengeService');
        const status = await challengeService.getChallengeStatus(
            await models.Challenge.findByPk(req.params.id),
            req.user.teamId
        );

        if (status === 'locked') {
            return res.status(403).json({
                success: false,
                error: {
                    code: 'CHALLENGE_LOCKED',
                    message: 'Challenge verrouillé.',
                },
            });
        }

        const filePath = path.join(config.paths.root, attachment.file_path);
        if (!fs.existsSync(filePath)) {
            return res.status(404).json({
                success: false,
                error: { code: 'FILE_NOT_FOUND', message: 'Fichier physique introuvable.' },
            });
        }

        res.download(filePath, attachment.file_name);
    } catch (err) {
        next(err);
    }
});

module.exports = router;