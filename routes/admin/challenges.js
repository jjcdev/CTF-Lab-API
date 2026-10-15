const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { body } = require('express-validator');

const { authenticate } = require('../middleware/authenticate');
const { requireTeamMember } = require('../middleware/authorize');
const { submitLimiter } = require('../middleware/rateLimiter');
const { validate } = require('../lib/validators');
const challengeService = require('../services/challengeService');
const models = require('../models');
const config = require('../config');
const constants = require('../lib/constants');
const { NotFoundError } = require('../lib/errors');

// ============================================
// MULTER — UPLOADS DE RENDUS
// ============================================
const submissionStorage = multer.memoryStorage();
const submissionUpload = multer({
    storage: submissionStorage,
    limits: { fileSize: constants.UPLOAD_LIMITS.submission },
    fileFilter: (req, file, cb) => {
        if (constants.ALLOWED_MIME_TYPES.submission.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Type de fichier non autorisé pour les rendus'));
        }
    },
});

// Toutes les routes exigent une authentification
router.use(authenticate);

// =====================================================================
// ⚠️ ORDRE CRITIQUE : routes littérales AVANT routes paramétrées
// =====================================================================

// ---------------------------------------------------------------------
// GET /challenges/terminal-config
// ---------------------------------------------------------------------
router.get('/terminal-config', requireTeamMember, async (req, res, next) => {
    try {
        res.json(await challengeService.getTerminalConfig(req.user.teamId));
    } catch (err) { next(err); }
});

// ---------------------------------------------------------------------
// GET /challenges (Liste avec masquage conditionnel)
// ---------------------------------------------------------------------
router.get('/', async (req, res, next) => {
    try {
        res.json(await challengeService.listChallenges(req.user.id, req.user.teamId));
    } catch (err) { next(err); }
});

// =====================================================================
// ROUTES PARAMÉTRÉES
// =====================================================================

// ---------------------------------------------------------------------
// GET /challenges/:id (Détail avec masquage conditionnel)
// ---------------------------------------------------------------------
router.get('/:id', async (req, res, next) => {
    try {
        res.json(await challengeService.getChallengeDetail(
            req.params.id,
            req.user.id,
            req.user.teamId
        ));
    } catch (err) { next(err); }
});

// ---------------------------------------------------------------------
// GET /challenges/:id/files/:fileId (Téléchargement pièce jointe)
// ---------------------------------------------------------------------
router.get('/:id/files/:fileId', async (req, res, next) => {
    try {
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

        // Vérification du masquage conditionnel
        const challenge = await models.Challenge.findByPk(req.params.id);
        const status = await challengeService.getChallengeStatus(challenge, req.user.teamId);

        if (status === 'locked') {
            return res.status(403).json({
                success: false,
                error: {
                    code: 'CHALLENGE_LOCKED',
                    title: 'Challenge verrouillé',
                    message: 'Vous devez déverrouiller ce challenge pour accéder à ses fichiers.',
                    severity: 'warning',
                    displayType: 'modal',
                },
            });
        }

        const filePath = path.join(config.paths.root, attachment.file_path);
        if (!fs.existsSync(filePath)) {
            return res.status(404).json({
                success: false,
                error: { code: 'FILE_NOT_FOUND', message: 'Fichier physique introuvable sur le serveur.' },
            });
        }

        res.download(filePath, attachment.file_name);
    } catch (err) {
        next(err);
    }
});

// ---------------------------------------------------------------------
// POST /challenges/:id/submit
// ---------------------------------------------------------------------
router.post(
    '/:id/submit',
    requireTeamMember,
    submitLimiter,
    validate([
        body('flag').trim().notEmpty().isLength({ min: 3, max: 500 }),
    ]),
    async (req, res, next) => {
        try {
            const result = await challengeService.submitFlag({
                challengeId: req.params.id,
                userId: req.user.id,
                teamId: req.user.teamId,
                flag: req.body.flag,
                ip: req.ip,
                userAgent: req.get('user-agent'),
            });

            res.json(result);
        } catch (err) { next(err); }
    }
);

// ---------------------------------------------------------------------
// POST /challenges/:id/upload-submission
// ---------------------------------------------------------------------
router.post(
    '/:id/upload-submission',
    requireTeamMember,
    submissionUpload.single('file'),
    async (req, res, next) => {
        try {
            if (!req.file) {
                return res.status(400).json({
                    success: false,
                    error: { code: 'NO_FILE', message: 'Aucun fichier fourni.' },
                });
            }

            const result = await challengeService.uploadSubmission({
                challengeId: req.params.id,
                userId: req.user.id,
                teamId: req.user.teamId,
                file: req.file,
            });

            res.json({
                success: true,
                message: 'Fichier téléversé avec succès.',
                submission: result,
            });
        } catch (err) { next(err); }
    }
);

// ---------------------------------------------------------------------
// DELETE /challenges/:id/upload-submission
// ---------------------------------------------------------------------
router.delete(
    '/:id/upload-submission',
    requireTeamMember,
    async (req, res, next) => {
        try {
            await challengeService.deleteSubmission({
                challengeId: req.params.id,
                teamId: req.user.teamId,
            });

            res.json({
                success: true,
                message: 'Rendu annulé et fichier supprimé.',
            });
        } catch (err) { next(err); }
    }
);

// ---------------------------------------------------------------------
// GET /challenges/:id/solves
// ---------------------------------------------------------------------
router.get('/:id/solves', async (req, res, next) => {
    try {
        res.json(await challengeService.getSolves(req.params.id));
    } catch (err) { next(err); }
});

// ---------------------------------------------------------------------
// POST /challenges/:id/start
// ---------------------------------------------------------------------
router.post(
    '/:id/start',
    requireTeamMember,
    validate([
        body('confirm').isBoolean().equals('true').withMessage('Confirmation requise'),
    ]),
    async (req, res, next) => {
        try {
            const result = await challengeService.startChallenge({
                challengeId: req.params.id,
                userId: req.user.id,
                teamId: req.user.teamId,
            });

            if (result.alreadySolved) {
                return res.json({ success: true, message: 'Challenge déjà résolu.', alreadySolved: true });
            }
            if (result.alreadyStarted) {
                return res.json({ success: true, message: 'Challenge déjà démarré.', alreadyStarted: true, lockedAt: result.lockedAt });
            }

            res.json({
                success: true,
                message: 'Challenge démarré. Composition d\'équipe figée.',
                challenge: result,
            });
        } catch (err) { next(err); }
    }
);

// ---------------------------------------------------------------------
// GET /challenges/:id/team-status
// ---------------------------------------------------------------------
router.get('/:id/team-status', requireTeamMember, async (req, res, next) => {
    try {
        res.json(await challengeService.getTeamStatus(req.params.id, req.user.teamId));
    } catch (err) { next(err); }
});

// ---------------------------------------------------------------------
// GET /challenges/:id/hints
// ---------------------------------------------------------------------
router.get('/:id/hints', async (req, res, next) => {
    try {
        res.json(await challengeService.getHints(req.params.id, req.user.teamId));
    } catch (err) { next(err); }
});

// ---------------------------------------------------------------------
// GET /challenges/:id/hints/:hintId
// ---------------------------------------------------------------------
router.get('/:id/hints/:hintId', async (req, res, next) => {
    try {
        res.json(await challengeService.getHintDetail(req.params.id, req.params.hintId, req.user.teamId));
    } catch (err) { next(err); }
});

// ---------------------------------------------------------------------
// POST /challenges/:id/hints/:hintId/unlock
// ---------------------------------------------------------------------
router.post(
    '/:id/hints/:hintId/unlock',
    requireTeamMember,
    validate([
        body('confirm').isBoolean().equals('true').withMessage('Confirmation requise'),
    ]),
    async (req, res, next) => {
        try {
            const result = await challengeService.unlockHint({
                challengeId: req.params.id,
                hintId: req.params.hintId,
                teamId: req.user.teamId,
                userId: req.user.id,
            });

            res.json({
                success: true,
                hint: result.hint,
                deductedPoints: result.deductedPoints,
                newTotalScore: result.newTotalScore,
            });
        } catch (err) { next(err); }
    }
);

module.exports = router;