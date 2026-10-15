const express = require('express');
const router = express.Router();
const { body } = require('express-validator');

const { validate } = require('../../lib/validators');
const siteTemplateService = require('../../services/siteTemplateService');
const logger = require('../../lib/logger');

// =====================================================================
// GET /admin/site-templates
// =====================================================================
router.get('/', async (req, res, next) => {
    try {
        res.json(await siteTemplateService.listTemplates());
    } catch (err) { next(err); }
});

// =====================================================================
// GET /admin/site-templates/:templateId
// =====================================================================
router.get('/:templateId', async (req, res, next) => {
    try {
        res.json(await siteTemplateService.getTemplate(req.params.templateId));
    } catch (err) { next(err); }
});

// =====================================================================
// POST /admin/site-templates
// =====================================================================
router.post(
    '/',
    validate([
        body('name').trim().notEmpty().isLength({ min: 2, max: 100 }),
        body('htmlTemplate').notEmpty(),
        body('cssTemplate').optional(),
        body('jsTemplate').optional(),
        body('description').optional().trim(),
        body('category').optional().trim(),
        body('variablesSchema').optional().isObject(),
    ]),
    async (req, res, next) => {
        try {
            const template = await siteTemplateService.createTemplate(req.body);

            logger.audit(`Template créé: ${template.id}`, { actor: req.user.id });

            res.status(201).json({
                success: true,
                message: 'Template créé.',
                template,
            });
        } catch (err) { next(err); }
    }
);

// =====================================================================
// PUT /admin/site-templates/:templateId
// =====================================================================
router.put(
    '/:templateId',
    validate([
        body('name').optional().trim().isLength({ min: 2, max: 100 }),
        body('htmlTemplate').optional().notEmpty(),
    ]),
    async (req, res, next) => {
        try {
            const template = await siteTemplateService.updateTemplate(req.params.templateId, req.body);

            logger.audit(`Template mis à jour: ${req.params.templateId}`, { actor: req.user.id });

            res.json({
                success: true,
                message: 'Template mis à jour.',
                template,
            });
        } catch (err) { next(err); }
    }
);

// =====================================================================
// DELETE /admin/site-templates/:templateId
// =====================================================================
router.delete('/:templateId', async (req, res, next) => {
    try {
        await siteTemplateService.deleteTemplate(req.params.templateId);

        logger.audit(`Template supprimé: ${req.params.templateId}`, { actor: req.user.id });

        res.json({ success: true, message: 'Template supprimé.' });
    } catch (err) { next(err); }
});

module.exports = router;