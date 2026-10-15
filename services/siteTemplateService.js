const models = require('../models');
const logger = require('../lib/logger');
const { NotFoundError } = require('../lib/errors');

/**
 * Liste tous les templates
 */
async function listTemplates() {
    const templates = await models.SiteTemplate.findAll({
        order: [['category', 'ASC'], ['name', 'ASC']],
    });

    return templates.map(t => ({
        id: t.id,
        name: t.name,
        description: t.description,
        category: t.category,
        isSystem: t.is_system,
        variablesSchema: t.variables_schema_json,
        createdAt: t.created_at,
    }));
}

/**
 * Récupère un template avec son contenu complet
 */
async function getTemplate(templateId) {
    const template = await models.SiteTemplate.findByPk(templateId);
    if (!template) throw new NotFoundError('Template');

    return {
        id: template.id,
        name: template.name,
        description: template.description,
        category: template.category,
        htmlTemplate: template.html_template,
        cssTemplate: template.css_template,
        jsTemplate: template.js_template,
        variablesSchema: template.variables_schema_json,
        isSystem: template.is_system,
    };
}

/**
 * Crée un template custom
 */
async function createTemplate({ name, description, category, htmlTemplate, cssTemplate, jsTemplate, variablesSchema }) {
    const template = await models.SiteTemplate.create({
        name,
        description: description || null,
        category: category || 'custom',
        html_template: htmlTemplate,
        css_template: cssTemplate || null,
        js_template: jsTemplate || null,
        variables_schema_json: variablesSchema || {},
        is_system: false,
    });

    logger.info(`Template créé: ${template.id} (${name})`);

    return {
        id: template.id,
        name: template.name,
        category: template.category,
    };
}

/**
 * Met à jour un template (custom uniquement)
 */
async function updateTemplate(templateId, updates) {
    const template = await models.SiteTemplate.findByPk(templateId);
    if (!template) throw new NotFoundError('Template');

    if (template.is_system) {
        throw new Error('Les templates système ne peuvent pas être modifiés');
    }

    const allowed = ['name', 'description', 'category', 'htmlTemplate', 'cssTemplate', 'jsTemplate', 'variablesSchema'];
    const dbUpdates = {};

    if (updates.name) dbUpdates.name = updates.name;
    if (updates.description !== undefined) dbUpdates.description = updates.description;
    if (updates.category) dbUpdates.category = updates.category;
    if (updates.htmlTemplate) dbUpdates.html_template = updates.htmlTemplate;
    if (updates.cssTemplate !== undefined) dbUpdates.css_template = updates.cssTemplate;
    if (updates.jsTemplate !== undefined) dbUpdates.js_template = updates.jsTemplate;
    if (updates.variablesSchema !== undefined) dbUpdates.variables_schema_json = updates.variablesSchema;

    await template.update(dbUpdates);

    logger.info(`Template mis à jour: ${templateId}`);

    return { id: template.id, name: template.name };
}

/**
 * Supprime un template custom
 */
async function deleteTemplate(templateId) {
    const template = await models.SiteTemplate.findByPk(templateId);
    if (!template) throw new NotFoundError('Template');

    if (template.is_system) {
        throw new Error('Les templates système ne peuvent pas être supprimés');
    }

    // Vérifier qu'aucun site n'utilise ce template
    const sitesUsing = await models.Site.count({ where: { template_id: templateId } });
    if (sitesUsing > 0) {
        throw new Error(`Ce template est utilisé par ${sitesUsing} site(s). Dissociez-les d'abord.`);
    }

    await template.destroy();

    logger.info(`Template supprimé: ${templateId}`);

    return { success: true };
}

module.exports = {
    listTemplates,
    getTemplate,
    createTemplate,
    updateTemplate,
    deleteTemplate,
};