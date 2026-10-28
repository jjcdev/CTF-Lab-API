const express = require('express');
const router = express.Router();
const multer = require('multer');
const { body } = require('express-validator');

const { validate } = require('../../lib/validators');
const siteService = require('../../services/siteService');

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 50 * 1024 * 1024 },
});

router.get('/', async (req, res, next) => {
    try {
        res.json(await siteService.listSites());
    } catch (err) {
        next(err);
    }
});

router.get('/:siteId', async (req, res, next) => {
    try {
        res.json(await siteService.getSite(req.params.siteId));
    } catch (err) {
        next(err);
    }
});

router.post('/', validate([
    body('name').trim().notEmpty(),
    body('mode').isIn(['upload', 'config']),
]), async (req, res, next) => {
    try {
        const site = await siteService.createSite(req.body);
        res.status(201).json({ success: true, site });
    } catch (err) {
        next(err);
    }
});

router.put('/:siteId', async (req, res, next) => {
    try {
        const site = await siteService.updateSite(req.params.siteId, req.body);
        res.json({ success: true, site });
    } catch (err) {
        next(err);
    }
});

router.delete('/:siteId', async (req, res, next) => {
    try {
        await siteService.deleteSite(req.params.siteId);
        res.json({ success: true });
    } catch (err) {
        next(err);
    }
});

router.post('/:siteId/upload', upload.single('archive'), async (req, res, next) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, error: { code: 'NO_FILE', message: 'Aucun fichier' } });
        }
        const result = await siteService.uploadArchive(req.params.siteId, req.file);
        res.json(result);
    } catch (err) {
        next(err);
    }
});

router.post('/:siteId/files', upload.single('file'), async (req, res, next) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, error: { code: 'NO_FILE', message: 'Aucun fichier' } });
        }
        const file = await siteService.uploadFile(req.params.siteId, req.file);
        res.status(201).json({ success: true, file });
    } catch (err) {
        next(err);
    }
});

router.delete('/:siteId/files/:fileId', async (req, res, next) => {
    try {
        await siteService.deleteFile(req.params.siteId, req.params.fileId);
        res.json({ success: true });
    } catch (err) {
        next(err);
    }
});

router.post('/:siteId/deploy', validate([
    body('networkIds').isArray({ min: 1 }),
]), async (req, res, next) => {
    try {
        const site = await siteService.deploySite(req.params.siteId, req.body.networkIds, req.body.domains);
        res.json({ success: true, site });
    } catch (err) {
        next(err);
    }
});

router.post('/:siteId/undeploy', async (req, res, next) => {
    try {
        await siteService.undeploySite(req.params.siteId, req.body.networkIds);
        res.json({ success: true });
    } catch (err) {
        next(err);
    }
});

router.get('/:siteId/preview', async (req, res, next) => {
    try {
        const result = await siteService.previewSite(req.params.siteId);
        res.set('Content-Type', 'text/html; charset=utf-8');
        res.send(result.html);
    } catch (err) {
        next(err);
    }
});

module.exports = router;