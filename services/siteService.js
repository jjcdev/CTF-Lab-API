const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const AdmZip = require('adm-zip');
const mime = require('mime-types');
const { Op } = require('sequelize');

const models = require('../models');
const config = require('../config');
const logger = require('../lib/logger');
const { NotFoundError } = require('../lib/errors');
const constants = require('../lib/constants');

// ============================================
// LIMITES
// ============================================
const MAX_SITES_PER_NETWORK = 20;
const MAX_FILES_PER_SITE = 100;
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
const MAX_ZIP_SIZE = 50 * 1024 * 1024;  // 50 MB

// ============================================
// LISTE DES SITES
// ============================================
async function listSites() {
    const sites = await models.Site.findAll({
        include: [
            { model: models.SiteTemplate, as: 'template', attributes: ['id', 'name'] },
            { model: models.SiteDeployment, as: 'deployments', attributes: ['id', 'network_id', 'domain', 'deployed'] },
        ],
        order: [['created_at', 'DESC']],
    });

    return sites.map(s => ({
        id: s.id,
        name: s.name,
        mode: s.mode,
        templateName: s.template?.name || null,
        entryPoint: s.entry_point,
        deployments: (s.deployments || []).map(d => ({
            networkId: d.network_id,
            domain: d.domain,
            deployed: d.deployed,
        })),
        createdAt: s.created_at,
    }));
}

/**
 * Détail d'un site
 */
async function getSite(siteId) {
    const site = await models.Site.findByPk(siteId, {
        include: [
            { model: models.SiteTemplate, as: 'template' },
            { model: models.SiteConfig, as: 'config' },
            { model: models.SiteFile, as: 'files', attributes: ['id', 'path', 'mime_type', 'size_bytes', 'sha256'] },
            { model: models.SiteDeployment, as: 'deployments' },
        ],
    });

    if (!site) throw new NotFoundError('Site');

    const response = {
        id: site.id,
        name: site.name,
        mode: site.mode,
        templateId: site.template_id,
        templateName: site.template?.name || null,
        entryPoint: site.entry_point,
        deployments: (site.deployments || []).map(d => ({
            id: d.id,
            networkId: d.network_id,
            domain: d.domain,
            deployed: d.deployed,
            configOverride: d.config_override_json,
            deployedAt: d.deployed_at,
        })),
        filesCount: (site.files || []).length,
        createdAt: site.created_at,
    };

    if (site.mode === 'config' && site.config) {
        response.config = {
            title: site.config.title,
            metaDescription: site.config.meta_description,
            customHead: site.config.custom_head,
            bodyContent: site.config.body_content,
            customCss: site.config.custom_css,
            customJs: site.config.custom_js,
            robotsTxt: site.config.robots_txt,
            readmeMd: site.config.readme_md,
            extraJson: site.config.extra_json,
            variables: site.config.variables_json,
        };
    }

    if (site.mode === 'upload') {
        response.files = (site.files || []).map(f => ({
            id: f.id,
            path: f.path,
            mimeType: f.mime_type,
            sizeBytes: f.size_bytes,
            sha256: f.sha256,
        }));
    }

    return response;
}

/**
 * Crée un site
 */
async function createSite({ name, mode, templateId, entryPoint }) {
    if (!['upload', 'config'].includes(mode)) {
        throw new Error('Mode invalide. Doit être "upload" ou "config".');
    }

    if (templateId) {
        const template = await models.SiteTemplate.findByPk(templateId);
        if (!template) throw new NotFoundError('Template');
    }

    const site = await models.Site.create({
        name,
        mode,
        template_id: templateId || null,
        entry_point: entryPoint || 'index.html',
    });

    // Si mode config, créer la config par défaut
    if (mode === 'config') {
        await models.SiteConfig.create({
            site_id: site.id,
            title: name,
            robots_txt: 'User-agent: *\nDisallow: /',
        });
    }

    logger.info(`Site créé: ${site.id} (${name}) en mode ${mode}`);

    return { id: site.id, name: site.name, mode: site.mode };
}

/**
 * Met à jour un site (métadonnées)
 */
async function updateSite(siteId, updates) {
    const site = await models.Site.findByPk(siteId);
    if (!site) throw new NotFoundError('Site');

    const dbUpdates = {};
    if (updates.name) dbUpdates.name = updates.name;
    if (updates.entryPoint) dbUpdates.entry_point = updates.entryPoint;
    if (updates.templateId !== undefined) dbUpdates.template_id = updates.templateId;

    await site.update(dbUpdates);

    // Mise à jour de la config si mode config
    if (site.mode === 'config' && updates.config) {
        const configUpdates = {};
        const cfg = updates.config;

        if (cfg.title !== undefined) configUpdates.title = cfg.title;
        if (cfg.metaDescription !== undefined) configUpdates.meta_description = cfg.metaDescription;
        if (cfg.customHead !== undefined) configUpdates.custom_head = cfg.customHead;
        if (cfg.bodyContent !== undefined) configUpdates.body_content = cfg.bodyContent;
        if (cfg.customCss !== undefined) configUpdates.custom_css = cfg.customCss;
        if (cfg.customJs !== undefined) configUpdates.custom_js = cfg.customJs;
        if (cfg.robotsTxt !== undefined) configUpdates.robots_txt = cfg.robotsTxt;
        if (cfg.readmeMd !== undefined) configUpdates.readme_md = cfg.readmeMd;
        if (cfg.extraJson !== undefined) configUpdates.extra_json = cfg.extraJson;
        if (cfg.variables !== undefined) configUpdates.variables_json = cfg.variables;

        await models.SiteConfig.update(configUpdates, {
            where: { site_id: siteId },
        });
    }

    logger.info(`Site mis à jour: ${siteId}`);

    return { id: site.id, name: site.name };
}

/**
 * Supprime un site
 */
async function deleteSite(siteId) {
    const site = await models.Site.findByPk(siteId, {
        include: [{ model: models.SiteDeployment, as: 'deployments' }],
    });
    if (!site) throw new NotFoundError('Site');

    // Vérifier qu'aucun déploiement actif
    const activeDeployments = (site.deployments || []).filter(d => d.deployed);
    if (activeDeployments.length > 0) {
        throw new Error('Undéployez le site avant de le supprimer');
    }

    // Supprimer les fichiers physiques (mode upload)
    if (site.mode === 'upload') {
        const siteDir = path.join(config.uploads.sitesDir, siteId);
        if (fs.existsSync(siteDir)) {
            fs.rmSync(siteDir, { recursive: true, force: true });
        }
    }

    // Cascade : SiteFile, SiteConfig, SiteDeployment seront supprimés via FK CASCADE
    await site.destroy();

    logger.info(`Site supprimé: ${siteId}`);

    return { success: true };
}

/**
 * Upload d'un ZIP (mode upload)
 */
async function uploadSiteArchive(siteId, zipBuffer, originalName) {
    const site = await models.Site.findByPk(siteId);
    if (!site) throw new NotFoundError('Site');
    if (site.mode !== 'upload') {
        throw new Error('Ce site n\'est pas en mode upload');
    }

    if (zipBuffer.length > MAX_ZIP_SIZE) {
        throw new Error(`ZIP trop volumineux (max ${MAX_ZIP_SIZE / 1024 / 1024} MB)`);
    }

    // Extraire le ZIP
    const zip = new AdmZip(zipBuffer);
    const entries = zip.getEntries();

    if (entries.length > MAX_FILES_PER_SITE) {
        throw new Error(`Trop de fichiers dans l'archive (max ${MAX_FILES_PER_SITE})`);
    }

    // Supprimer les anciens fichiers
    const oldFiles = await models.SiteFile.findAll({ where: { site_id: siteId } });
    for (const f of oldFiles) {
        await f.destroy();
    }

    // Nettoyer le dossier physique
    const siteDir = path.join(config.uploads.sitesDir, siteId);
    if (fs.existsSync(siteDir)) {
        fs.rmSync(siteDir, { recursive: true, force: true });
    }
    fs.mkdirSync(siteDir, { recursive: true });

    // Extraire et enregistrer chaque fichier
    const newFiles = [];
    for (const entry of entries) {
        if (entry.isDirectory) continue;

        // Normaliser le chemin (enlever ./ ou / au début)
        let entryPath = entry.entryName.replace(/^\.\//, '').replace(/^\//, '');

        // Vérifier taille individuelle
        if (entry.header.size > MAX_FILE_SIZE) {
            throw new Error(`Fichier trop volumineux: ${entryPath} (max ${MAX_FILE_SIZE / 1024 / 1024} MB)`);
        }

        // Sécurité : empêcher path traversal
        if (entryPath.includes('..')) {
            throw new Error(`Chemin invalide: ${entryPath}`);
        }

        const content = entry.getData();
        const mimeType = mime.lookup(entryPath) || 'application/octet-stream';
        const sha256 = createHash('sha256').update(content).digest('hex');

        // Écrire sur le disque
        const fullPath = path.join(siteDir, entryPath);
        fs.mkdirSync(path.dirname(fullPath), { recursive: true });
        fs.writeFileSync(fullPath, content);

        // Enregistrer en BDD
        const file = await models.SiteFile.create({
            site_id: siteId,
            path: '/' + entryPath,
            content: content,
            mime_type: mimeType,
            size_bytes: content.length,
            sha256,
        });

        newFiles.push({
            id: file.id,
            path: file.path,
            mimeType: file.mime_type,
            sizeBytes: file.size_bytes,
        });
    }

    // Vérifier que l'entry point existe
    const entryPointPath = '/' + site.entry_point;
    const hasEntryPoint = newFiles.some(f => f.path === entryPointPath);
    if (!hasEntryPoint) {
        logger.warn(`Entry point ${site.entry_point} non trouvé dans l'archive`);
    }

    logger.info(`ZIP uploadé pour site ${siteId}: ${newFiles.length} fichiers`);

    return {
        filesCount: newFiles.length,
        files: newFiles,
        hasEntryPoint,
    };
}

/**
 * Upload d'un fichier unique (mode upload)
 */
async function uploadSiteFile(siteId, file) {
    const site = await models.Site.findByPk(siteId);
    if (!site || site.mode !== 'upload') {
        throw new Error('Site non trouvé ou mode invalide');
    }

    // Vérifier nombre max de fichiers
    const count = await models.SiteFile.count({ where: { site_id: siteId } });
    if (count >= MAX_FILES_PER_SITE) {
        throw new Error(`Nombre max de fichiers atteint (${MAX_FILES_PER_SITE})`);
    }

    const filePath = file.fieldname || file.originalname;
    const normalizedPath = '/' + filePath.replace(/^\.\//, '').replace(/^\//, '');

    if (normalizedPath.includes('..')) {
        throw new Error('Chemin invalide');
    }

    const content = file.buffer;
    const sha256 = createHash('sha256').update(content).digest('hex');

    // Écrire sur le disque
    const siteDir = path.join(config.uploads.sitesDir, siteId);
    const fullPath = path.join(siteDir, normalizedPath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content);

    // Supprimer l'ancien fichier s'il existe au même chemin
    const existing = await models.SiteFile.findOne({
        where: { site_id: siteId, path: normalizedPath },
    });
    if (existing) {
        await existing.destroy();
    }

    const newFile = await models.SiteFile.create({
        site_id: siteId,
        path: normalizedPath,
        content,
        mime_type: file.mimetype,
        size_bytes: content.length,
        sha256,
    });

    return {
        id: newFile.id,
        path: newFile.path,
        mimeType: newFile.mime_type,
        sizeBytes: newFile.size_bytes,
    };
}

/**
 * Supprime un fichier d'un site
 */
async function deleteSiteFile(siteId, fileId) {
    const file = await models.SiteFile.findOne({
        where: { id: fileId, site_id: siteId },
    });
    if (!file) throw new NotFoundError('Fichier');

    // Supprimer du disque
    const siteDir = path.join(config.uploads.sitesDir, siteId);
    const fullPath = path.join(siteDir, file.path);
    if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
    }

    await file.destroy();

    return { success: true };
}

/**
 * Prévisualisation d'un site (HTML rendu)
 */
async function previewSite(siteId) {
    const site = await models.Site.findByPk(siteId, {
        include: [
            { model: models.SiteTemplate, as: 'template' },
            { model: models.SiteConfig, as: 'config' },
        ],
    });

    if (!site) throw new NotFoundError('Site');

    if (site.mode === 'upload') {
        // Retourner le contenu de l'entry point
        const entryFile = await models.SiteFile.findOne({
            where: { site_id: siteId, path: '/' + site.entry_point },
        });
        if (!entryFile) {
            return { html: '<html><body><h1>Entry point introuvable</h1></body></html>' };
        }
        return { html: entryFile.content.toString('utf-8') };
    }

    // Mode config : rendre le template
    return { html: renderSiteFromConfig(site) };
}

/**
 * Rendu HTML depuis la config (mode config)
 */
function renderSiteFromConfig(site) {
    const template = site.template;
    const cfg = site.config;

    if (!template) {
        // Pas de template : HTML minimal
        return `<!DOCTYPE html>
<html lang="fr">
<head>
    <meta charset="UTF-8">
    <title>${escapeHtml(cfg?.title || site.name)}</title>
    <style>${cfg?.custom_css || ''}</style>
</head>
<body>
    ${cfg?.body_content || '<h1>' + escapeHtml(cfg?.title || site.name) + '</h1>'}
    <script>${cfg?.custom_js || ''}</script>
</body>
</html>`;
    }

    // Remplacer les placeholders du template
    let html = template.html_template;
    const variables = cfg?.variables_json || {};

    // Variables explicites
    html = html.replace(/\{\{title\}\}/g, escapeHtml(cfg?.title || site.name));
    html = html.replace(/\{\{meta_description\}\}/g, escapeHtml(cfg?.meta_description || ''));
    html = html.replace(/\{\{custom_head\}\}/g, cfg?.custom_head || '');
    html = html.replace(/\{\{body_content\}\}/g, cfg?.body_content || '');
    html = html.replace(/\{\{css\}\}/g, cfg?.custom_css || template.css_template || '');
    html = html.replace(/\{\{js\}\}/g, cfg?.custom_js || template.js_template || '');

    // Variables du schema
    for (const [key, value] of Object.entries(variables)) {
        const regex = new RegExp(`\\{\\{${key}\\}\\}`, 'g');
        html = html.replace(regex, escapeHtml(String(value)));
    }

    return html;
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

module.exports = {
    listSites,
    getSite,
    createSite,
    updateSite,
    deleteSite,
    uploadSiteArchive,
    uploadSiteFile,
    deleteSiteFile,
    previewSite,
    renderSiteFromConfig,
    MAX_SITES_PER_NETWORK,
    MAX_FILES_PER_SITE,
};