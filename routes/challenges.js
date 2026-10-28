const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { body, query } = require('express-validator');

const { authenticate } = require('../middleware/authenticate');
const { validate } = require('../lib/validators');
const challengeService = require('../services/challengeService');
const flagAdminService = require('../services/flagAdminService');
const flagValidator = require('../services/flagValidator');
const osintVerifier = require('../services/osintVerifier');
const osintSearchService = require('../services/osintSearchService');
const models = require('../models');
const config = require('../config');
const { NotFoundError, ChallengeLockedError, NotTeamMemberError } = require('../lib/errors');

const submissionUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 20 * 1024 * 1024 },
});

const osintUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 20 * 1024 * 1024 },
});

router.get('/', authenticate, async (req, res, next) => {
    try {
        res.json(await challengeService.listChallenges(req.user.id, req.user.teamId));
    } catch (err) {
        next(err);
    }
});

router.get('/terminal-config', authenticate, async (req, res, next) => {
    try {
        res.json(await challengeService.getTerminalConfig(req.user.teamId));
    } catch (err) {
        next(err);
    }
});

router.get('/:id', authenticate, async (req, res, next) => {
    try {
        res.json(await challengeService.getChallengeDetail(req.params.id, req.user.id, req.user.teamId));
    } catch (err) {
        next(err);
    }
});

router.post('/:id/submit', authenticate, validate([
    body('flag').isString().trim().isLength({ min: 3, max: 500 }),
]), async (req, res, next) => {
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
    } catch (err) {
        next(err);
    }
});

router.post('/:id/upload-submission', authenticate, submissionUpload.single('file'), async (req, res, next) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, error: { code: 'NO_FILE', message: 'Aucun fichier fourni.' } });
        }
        const result = await challengeService.uploadSubmission({
            challengeId: req.params.id,
            userId: req.user.id,
            teamId: req.user.teamId,
            file: req.file,
        });
        res.json({ success: true, message: 'Fichier téléversé.', submission: result });
    } catch (err) {
        next(err);
    }
});

router.delete('/:id/upload-submission', authenticate, async (req, res, next) => {
    try {
        await challengeService.deleteSubmission({ challengeId: req.params.id, teamId: req.user.teamId });
        res.json({ success: true, message: 'Rendu annulé.' });
    } catch (err) {
        next(err);
    }
});

router.get('/:id/files/:fileId', authenticate, async (req, res, next) => {
    try {
        const attachment = await models.ChallengeAttachment.findOne({
            where: { id: req.params.fileId, challenge_id: req.params.id },
        });
        if (!attachment) throw new NotFoundError('Fichier');

        const challenge = await models.Challenge.findByPk(req.params.id);
        if (!challenge) throw new NotFoundError('Challenge');

        const status = await challengeService.getChallengeStatus(challenge, req.user.teamId);
        if (status === 'locked') throw new ChallengeLockedError();

        const fullPath = path.join(config.paths.root, attachment.file_path);
        if (!fs.existsSync(fullPath)) throw new NotFoundError('Fichier');

        res.set('Content-Type', attachment.mime_type);
        res.set('Content-Disposition', `attachment; filename="${attachment.file_name}"`);
        fs.createReadStream(fullPath).pipe(res);
    } catch (err) {
        next(err);
    }
});

router.get('/:id/solves', authenticate, async (req, res, next) => {
    try {
        res.json(await challengeService.getSolves(req.params.id));
    } catch (err) {
        next(err);
    }
});

router.post('/:id/start', authenticate, validate([
    body('confirm').isBoolean().equals('true'),
]), async (req, res, next) => {
    try {
        const result = await challengeService.startChallenge({
            challengeId: req.params.id,
            userId: req.user.id,
            teamId: req.user.teamId,
        });
        res.json({ success: true, message: 'Challenge démarré.', challenge: result });
    } catch (err) {
        next(err);
    }
});

router.get('/:id/team-status', authenticate, async (req, res, next) => {
    try {
        res.json(await challengeService.getTeamStatus(req.params.id, req.user.teamId));
    } catch (err) {
        next(err);
    }
});

router.get('/:id/hints', authenticate, async (req, res, next) => {
    try {
        res.json(await challengeService.getHints(req.params.id, req.user.teamId));
    } catch (err) {
        next(err);
    }
});

router.get('/:id/hints/:hintId', authenticate, async (req, res, next) => {
    try {
        res.json(await challengeService.getHintDetail(req.params.id, req.params.hintId, req.user.teamId));
    } catch (err) {
        next(err);
    }
});

router.post('/:id/hints/:hintId/unlock', authenticate, validate([
    body('confirm').isBoolean().equals('true'),
]), async (req, res, next) => {
    try {
        const result = await challengeService.unlockHint({
            challengeId: req.params.id,
            hintId: req.params.hintId,
            teamId: req.user.teamId,
            userId: req.user.id,
        });
        res.json({ success: true, ...result });
    } catch (err) {
        next(err);
    }
});

router.get('/:id/flag/token', authenticate, async (req, res, next) => {
    try {
        if (!req.user.teamId) throw new NotTeamMemberError();
        const token = await flagAdminService.getOrCreateFlagAccessToken(req.user.teamId, req.params.id, null);
        res.json({ success: true, token, expiresIn: 30, challengeId: req.params.id });
    } catch (err) {
        next(err);
    }
});

router.get('/:id/flag', authenticate, async (req, res, next) => {
    try {
        if (!req.user.teamId) throw new NotTeamMemberError();
        const token = req.get('X-CTF-Token');
        if (!token) {
            return res.status(401).json({ success: false, error: { code: 'FLAG_TOKEN_MISSING', message: 'Token d\'accès flag manquant.' } });
        }
        const access = await flagAdminService.validateFlagAccessToken(token, req.params.id);
        if (!access || access.teamId !== req.user.teamId) {
            return res.status(401).json({ success: false, error: { code: 'FLAG_TOKEN_INVALID', message: 'Token invalide ou déjà utilisé.' } });
        }
        const flag = await flagValidator.getDynamicFlagForTeam(req.params.id, access.teamId);
        res.json({ success: true, flag, expiresIn: 3600 });
    } catch (err) {
        next(err);
    }
});

router.get('/:id/osint/config', authenticate, async (req, res, next) => {
    try {
        const osintCfg = await models.OsintConfig.findOne({ where: { challenge_id: req.params.id } });
        if (!osintCfg) throw new NotFoundError('Config OSINT');
        res.json({
            mode: osintCfg.mode,
            internetEnabled: osintCfg.internet_enabled,
            verificationType: osintCfg.verification_type,
            allowlist: osintCfg.allowlist,
        });
    } catch (err) {
        next(err);
    }
});

router.get('/:id/osint/search', authenticate, validate([
    query('q').isString().trim().isLength({ min: 2 }),
]), async (req, res, next) => {
    try {
        res.json(await osintSearchService.searchOsintSites(req.params.id, req.query.q, req.user.teamId));
    } catch (err) {
        next(err);
    }
});

router.post('/:id/osint/verify', authenticate, osintUpload.single('proof'), async (req, res, next) => {
    try {
        const contentType = req.get('Content-Type') || '';
        if (contentType.startsWith('multipart/')) {
            if (!req.file) {
                return res.status(400).json({ success: false, error: { code: 'NO_FILE', message: 'Preuve requise.' } });
            }
            const result = await osintVerifier.submitProof({
                challengeId: req.params.id,
                teamId: req.user.teamId,
                userId: req.user.id,
                file: req.file,
                description: req.body.description,
            });
            return res.json(result);
        }
        const { questionId, answerText } = req.body;
        if (!questionId || !answerText) {
            return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'questionId et answerText requis.' } });
        }
        const result = await osintVerifier.verifyQuestionAnswer({
            challengeId: req.params.id,
            teamId: req.user.teamId,
            userId: req.user.id,
            questionId,
            answerText,
        });
        res.json(result);
    } catch (err) {
        next(err);
    }
});

router.get('/:id/osint/graph', authenticate, async (req, res, next) => {
    try {
        res.json(await osintSearchService.getOsintGraph(req.params.id));
    } catch (err) {
        next(err);
    }
});

module.exports = router;