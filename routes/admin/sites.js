const express = require('express');
const router = express.Router();
const multer = require('multer');
const { body, param } = require('express-validator');

const { validate } = require('../../lib/validators');
const siteService = require('../../services/siteService');
const siteDeployer = require('../../services/siteDeployer');
const logger = require('../../lib/logger');
const constants = require('../../lib/constants');

// ============================================
// MULTER — UPLOADS
// ============================================
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB
    fileFilter: (req, file, cb) => {
        if (file.mimetype === 'application/zip' || file.mimetype === 'application/x-zip-compressed') {
            cb(null, true);
        } else {
            cb(new Error('Seuls les fichiers ZIP sont acceptés'));
        }
    },
});

// =====================================================================
// GET /admin/sites
// =====================================================================
router.get('/', async (req, res, next) => {
    try {
        res.json(await siteService.listSites());
    } catch (err) { next(err); }
});

// =====================================================================
// GET /admin/sites/:siteId
// =====================================================================
router.get('/:siteId', async (req, res, next) => {
    try {
        res.json(await siteService.getSite(req.params.siteId));
    } catch (err) { next(err); }
});

// =====================================================================
// POST /admin/sites
// =====================================================================
router.post(
    '/',
    validate([
        body('name').trim().notEmpty().isLength({ min: 2, max: 100 }),
        body('mode').isIn(['upload', 'config']),
        body('templateId').optional().trim(),
        body('entryPoint').optional().trim(),
    ]),
    async (req, res, next) => {
        try {
            const site = await siteService.createSite({
                name: req.body.name,
                mode: req.body.mode,
                templateId: req.body.templateId,
                entryPoint: req.body.entryPoint,
            });

            logger.audit(`Site créé: ${site.id}`, { actor: req.user.id });

            res.status(201).json({
                success: true,
                message: 'Site créé.',
                site,
            });
        } catch (err) { next(err); }
    }
);

// =====================================================================
// PUT /admin/sites/:siteId
// =====================================================================
router.put(
    '/:siteId',
    validate([
        body('name').optional().trim().isLength({ min: 2, max: 100 }),
        body('entryPoint').optional().trim(),
        body('templateId').optional(),
        body('config').optional().isObject(),
    ]),
    async (req, res, next) => {
        try {
            const site = await siteService.updateSite(req.params.siteId, req.body);

            logger.audit(`Site mis à jour: ${req.params.siteId}`, { actor: req.user.id });

            res.json({
                success: true,
                message: 'Site mis à jour.',
                site,
            });
        } catch (err) { next(err); }
    }
);

// =====================================================================
// DELETE /admin/sites/:siteId
// =====================================================================
router.delete('/:siteId', async (req, res, next) => {
    try {
        await siteService.deleteSite(req.params.siteId);

        logger.audit(`Site supprimé: ${req.params.siteId}`, { actor: req.user.id });

        res.json({ success: true, message: 'Site supprimé.' });
    } catch (err) { next(err); }
});

// =====================================================================
// POST /admin/sites/:siteId/upload — Upload ZIP
// =====================================================================
router.post(
    '/:siteId/upload',
    upload.single('archive'),
    async (req, res, next) => {
        try {
            if (!req.file) {
                return res.status(400).json({
                    success: false,
                    error: { code: 'NO_FILE', message: 'Aucun fichier ZIP fourni.' },
                });
            }

            const result = await siteService.uploadSiteArchive(
                req.params.siteId,
                req.file.buffer,
                req.file.originalname
            );

            logger.audit(`ZIP uploadé pour site ${req.params.siteId}`, {
                actor: req.user.id,
                filesCount: result.filesCount,
            });

            res.json({
                success: true,
                message: 'Archive décompressée avec succès.',
                upload: result,
            });
        } catch (err) { next(err); }
    }
);

// =====================================================================
// POST /admin/sites/:siteId/files — Upload fichier unique
// =====================================================================
router.post(
    '/:siteId/files',
    multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } }).single('file'),
    async (req, res, next) => {
        try {
            if (!req.file) {
                return res.status(400).json({
                    success: false,
                    error: { code: 'NO_FILE', message: 'Aucun fichier fourni.' },
                });
            }

            const file = await siteService.uploadSiteFile(req.params.siteId, req.file);

            res.json({
                success: true,
                message: 'Fichier ajouté.',
                file,
            });
        } catch (err) { next(err); }
    }
);

// =====================================================================
// DELETE /admin/sites/:siteId/files/:fileId
// =====================================================================
router.delete('/:siteId/files/:fileId', async (req, res, next) => {
    try {
        await siteService.deleteSiteFile(req.params.siteId, req.params.fileId);

        res.json({ success: true, message: 'Fichier supprimé.' });
    } catch (err) { next(err); }
});

// =====================================================================
// POST /admin/sites/:siteId/deploy
// =====================================================================
router.post(
    '/:siteId/deploy',
    validate([
        body('networkIds').isArray({ min: 1 }),
        body('domain').trim().notEmpty(),
        body('configOverride').optional().isObject(),
        body('applyMode').optional().isIn(['live_update', 'restart_challenge']),
    ]),
    async (req, res, next) => {
        try {
            const result = await siteDeployer.deploySite({
                siteId: req.params.siteId,
                networkIds: req.body.networkIds,
                domain: req.body.domain,
                configOverride: req.body.configOverride,
                applyMode: req.body.applyMode || 'live_update',
            });

            logger.audit(`Site déployé: ${req.params.siteId}`, {
                actor: req.user.id,
                networks: req.body.networkIds,
                domain: req.body.domain,
            });

            res.json({
                success: true,
                message: 'Déploiement terminé.',
                deployment: result,
            });
        } catch (err) { next(err); }
    }
);

// =====================================================================
// POST /admin/sites/:siteId/undeploy
// =====================================================================
router.post(
    '/:siteId/undeploy',
    validate([
        body('networkIds').isArray({ min: 1 }),
    ]),
    async (req, res, next) => {
        try {
            const result = await siteDeployer.undeploySite({
                siteId: req.params.siteId,
                networkIds: req.body.networkIds,
            });

            logger.audit(`Site undéployé: ${req.params.siteId}`, {
                actor: req.user.id,
                networks: req.body.networkIds,
            });

            res.json({
                success: true,
                message: 'Retrait terminé.',
                deployment: result,
            });
        } catch (err) { next(err); }
    }
);

// =====================================================================
// GET /admin/sites/:siteId/preview
// =====================================================================
router.get('/:siteId/preview', async (req, res, next) => {
    try {
        const result = await siteService.previewSite(req.params.siteId);

        res.set('Content-Type', 'text/html; charset=utf-8');
        res.send(result.html);
    } catch (err) { next(err); }
});

module.exports = router;