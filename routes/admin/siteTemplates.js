const express = require('express');
const router = express.Router();
const { body } = require('express-validator');

const { validate } = require('../../lib/validators');
const templateService = require('../../services/templateService');
const models = require('../../models');
const { generateId, PREFIXES } = require('../../lib/ids');
const { NotFoundError, ValidationError } = require('../../lib/errors');

async function listDatabaseTemplates() {
    const templates = await models.SiteTemplate.findAll({ order: [['name', 'ASC']] });
    return templates.map(t => ({
        id: t.id,
        name: t.name,
        description: t.description,
        category: t.category,
        isSystem: t.is_system,
        source: 'database',
        variablesSchema: t.variables_schema_json,
        createdAt: t.created_at,
    }));
}

router.get('/', async (req, res, next) => {
    try {
        const fsTemplates = templateService.listTemplates().map(t => ({
            id: t.id,
            name: t.name,
            description: t.description,
            category: t.category,
            version: t.version,
            entryPoint: t.entryPoint,
            variables: t.variables,
            isSystem: true,
            source: 'filesystem',
        }));

        const fsIds = new Set(fsTemplates.map(t => t.id));
        const dbTemplates = (await listDatabaseTemplates()).filter(t => !fsIds.has(t.id));

        res.json([...fsTemplates, ...dbTemplates]);
    } catch (err) {
        next(err);
    }
});

router.get('/:templateId', async (req, res, next) => {
    try {
        if (templateService.templateExists(req.params.templateId)) {
            return res.json({
                source: 'filesystem',
                ...templateService.getTemplate(req.params.templateId),
            });
        }

        const tpl = await models.SiteTemplate.findByPk(req.params.templateId);
        if (!tpl) throw new NotFoundError('Template');

        return res.json({
            id: tpl.id,
            name: tpl.name,
            description: tpl.description,
            category: tpl.category,
            source: 'database',
            htmlTemplate: tpl.html_template,
            cssTemplate: tpl.css_template,
            jsTemplate: tpl.js_template,
            variablesSchema: tpl.variables_schema_json,
            isSystem: tpl.is_system,
        });
    } catch (err) {
        next(err);
    }
});

router.post('/', validate([
    body('name').trim().notEmpty(),
    body('htmlTemplate').trim().notEmpty(),
]), async (req, res, next) => {
    try {
        const id = generateId(PREFIXES.SITE_TEMPLATE);
        const tpl = await models.SiteTemplate.create({
            id,
            name: req.body.name.trim(),
            description: req.body.description,
            category: req.body.category,
            html_template: req.body.htmlTemplate,
            css_template: req.body.cssTemplate || '',
            js_template: req.body.jsTemplate || '',
            variables_schema_json: req.body.variablesSchema || null,
            is_system: false,
        });
        res.status(201).json({ success: true, template: tpl, source: 'database' });
    } catch (err) {
        next(err);
    }
});

router.put('/:templateId', async (req, res, next) => {
    try {
        if (templateService.templateExists(req.params.templateId)) {
            throw new ValidationError([{ field: 'id', message: 'Template filesystem en lecture seule' }]);
        }

        const tpl = await models.SiteTemplate.findByPk(req.params.templateId);
        if (!tpl) throw new NotFoundError('Template');
        if (tpl.is_system) throw new ValidationError([{ field: 'id', message: 'Template système non modifiable' }]);

        const updatesDb = {};
        if (req.body.name !== undefined) updatesDb.name = req.body.name.trim();
        if (req.body.description !== undefined) updatesDb.description = req.body.description;
        if (req.body.category !== undefined) updatesDb.category = req.body.category;
        if (req.body.htmlTemplate !== undefined) updatesDb.html_template = req.body.htmlTemplate;
        if (req.body.cssTemplate !== undefined) updatesDb.css_template = req.body.cssTemplate;
        if (req.body.jsTemplate !== undefined) updatesDb.js_template = req.body.jsTemplate;
        if (req.body.variablesSchema !== undefined) updatesDb.variables_schema_json = req.body.variablesSchema;

        await tpl.update(updatesDb);
        res.json({ success: true, template: tpl });
    } catch (err) {
        next(err);
    }
});

router.delete('/:templateId', async (req, res, next) => {
    try {
        if (templateService.templateExists(req.params.templateId)) {
            throw new ValidationError([{ field: 'id', message: 'Template filesystem en lecture seule (supprimer le dossier sur disque)' }]);
        }

        const tpl = await models.SiteTemplate.findByPk(req.params.templateId);
        if (!tpl) throw new NotFoundError('Template');
        if (tpl.is_system) throw new ValidationError([{ field: 'id', message: 'Template système non supprimable' }]);

        const sitesUsing = await models.Site.count({ where: { template_id: req.params.templateId } });
        if (sitesUsing > 0) {
            throw new ValidationError([{ field: 'id', message: `Template utilisé par ${sitesUsing} site(s)` }]);
        }

        await tpl.destroy();
        res.json({ success: true });
    } catch (err) {
        next(err);
    }
});

module.exports = router;