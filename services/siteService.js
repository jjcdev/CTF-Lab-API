const { Op } = require('sequelize');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const AdmZip = require('adm-zip');
const mime = require('mime-types');

const models = require('../models');
const config = require('../config');
const logger = require('../lib/logger');
const { generateId, PREFIXES } = require('../lib/ids');
const { getSequelize } = require('../config/database');
const siteDeployer = require('./siteDeployer');
const templateService = require('./templateService');
const templateRenderer = require('./templateRenderer');
const settingsService = require('./settingsService');

const { NotFoundError, ValidationError, ZipSlipDetectedError, FileTooLargeError } = require('../lib/errors');

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_ARCHIVE_SIZE = 50 * 1024 * 1024;

function validateZipEntry(entryPath) {
    if (!entryPath || entryPath.startsWith('/') || entryPath.includes('..') || entryPath.includes('\0')) return false;
    if (/[<>:"|?*]/.test(entryPath)) return false;
    const normalized = path.normalize(entryPath);
    if (normalized.length > 255) return false;
    return true;
}

function parseVariables(raw) {
    if (!raw) return {};
    if (typeof raw === 'string') {
        try {
            return JSON.parse(raw);
        } catch (err) {
            return {};
        }
    }
    if (typeof raw === 'object') return raw;
    return {};
}

async function listSites() {
    const sites = await models.Site.findAll({
        include: [
            { model: models.SiteConfig, as: 'config' },
            { model: models.SiteFile, as: 'files', attributes: ['id', 'path', 'mime_type', 'size_bytes'] },
            { model: models.SiteDeployment, as: 'deployments' },
        ],
        order: [['created_at', 'DESC']],
    });

    return sites.map(s => {
        let templateInfo = null;
        if (s.template_id) {
            try {
                const tpl = templateService.getTemplate(s.template_id);
                templateInfo = { id: tpl.id, name: tpl.name, category: tpl.category };
            } catch (err) {
                templateInfo = { id: s.template_id, name: null, category: null, missing: true };
            }
        }

        return {
            id: s.id,
            name: s.name,
            mode: s.mode,
            entryPoint: s.entry_point,
            templateId: s.template_id,
            templateName: templateInfo?.name || null,
            templateMissing: templateInfo?.missing || false,
            filesCount: (s.files || []).length,
            deployments: (s.deployments || []).map(d => ({
                id: d.id,
                networkId: d.network_id,
                domain: d.domain,
                deployed: d.deployed,
                deployedAt: d.deployed_at,
            })),
            createdAt: s.created_at,
        };
    });
}

async function getSite(siteId) {
    const site = await models.Site.findByPk(siteId, {
        include: [
            { model: models.SiteConfig, as: 'config' },
            { model: models.SiteFile, as: 'files' },
            { model: models.SiteDeployment, as: 'deployments' },
        ],
    });
    if (!site) throw new NotFoundError('Site');

    let template = null;
    if (site.template_id) {
        try {
            template = templateService.getTemplate(site.template_id);
            delete template.entryContent;
        } catch (err) {
            template = { id: site.template_id, missing: true };
        }
    }

    return {
        id: site.id,
        name: site.name,
        mode: site.mode,
        entryPoint: site.entry_point,
        templateId: site.template_id,
        template,
        config: site.config ? {
            title: site.config.title,
            metaDescription: site.config.meta_description,
            bodyContent: site.config.body_content,
            customCss: site.config.custom_css,
            customJs: site.config.custom_js,
            customHead: site.config.custom_head,
            robotsTxt: site.config.robots_txt,
            readmeMd: site.config.readme_md,
            variables: parseVariables(site.config.variables_json),
        } : null,
        files: (site.files || []).map(f => ({
            id: f.id,
            path: f.path,
            mimeType: f.mime_type,
            sizeBytes: f.size_bytes,
        })),
        deployments: (site.deployments || []).map(d => ({
            id: d.id,
            networkId: d.network_id,
            domain: d.domain,
            deployed: d.deployed,
            deployedAt: d.deployed_at,
        })),
        createdAt: site.created_at,
    };
}

async function createSite({ name, mode, templateId, entryPoint, config: siteConfig }) {
    if (!name?.trim()) throw new ValidationError([{ field: 'name', message: 'Nom requis' }]);
    if (!['upload', 'config'].includes(mode)) throw new ValidationError([{ field: 'mode', message: 'Mode invalide' }]);

    if (mode === 'config') {
        if (!templateId) throw new ValidationError([{ field: 'templateId', message: 'Template requis en mode config' }]);
        if (!templateService.templateExists(templateId)) {
            throw new ValidationError([{ field: 'templateId', message: `Template introuvable: ${templateId}` }]);
        }
    }

    const siteId = generateId(PREFIXES.SITE);
    const tx = await getSequelize().transaction();

    try {
        await models.Site.create({
            id: siteId,
            name: name.trim(),
            mode,
            template_id: templateId || null,
            entry_point: entryPoint || 'index.html',
        }, { transaction: tx });

        if (mode === 'config') {
            const settings = await settingsService.getAllSettings();
            const variables = siteConfig?.variables || {};

            await models.SiteConfig.create({
                site_id: siteId,
                title: siteConfig?.title || name,
                meta_description: siteConfig?.metaDescription || '',
                custom_head: siteConfig?.customHead || '',
                body_content: siteConfig?.bodyContent || '',
                custom_css: siteConfig?.customCss || '',
                custom_js: siteConfig?.customJs || '',
                robots_txt: siteConfig?.robotsTxt || settings.site_default_robots_txt || 'User-agent: *\nDisallow: /',
                readme_md: siteConfig?.readmeMd || '',
                extra_json: siteConfig?.extraJson || null,
                variables_json: Object.keys(variables).length > 0 ? JSON.stringify(variables) : null,
            }, { transaction: tx });
        } else {
            const uploadDir = path.join(config.uploads.sitesDir, siteId);
            if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
        }

        await tx.commit();
        logger.info(`Site créé: ${siteId} (${name}, mode=${mode})`);
        return await getSite(siteId);
    } catch (err) {
        await tx.rollback();
        throw err;
    }
}

async function updateSite(siteId, updates) {
    const site = await models.Site.findByPk(siteId);
    if (!site) throw new NotFoundError('Site');

    const tx = await getSequelize().transaction();
    try {
        const siteUpdates = {};
        if (updates.name !== undefined) siteUpdates.name = updates.name.trim();
        if (updates.entryPoint !== undefined) siteUpdates.entry_point = updates.entryPoint;
        if (updates.templateId !== undefined) {
            if (updates.templateId && !templateService.templateExists(updates.templateId)) {
                throw new ValidationError([{ field: 'templateId', message: `Template introuvable: ${updates.templateId}` }]);
            }
            siteUpdates.template_id = updates.templateId || null;
        }
        if (Object.keys(siteUpdates).length > 0) {
            await site.update(siteUpdates, { transaction: tx });
        }

        if (updates.config) {
            const cfg = await models.SiteConfig.findOne({ where: { site_id: siteId }, transaction: tx });
            if (cfg) {
                const cfgUpdates = {};
                const fieldMap = {
                    title: 'title',
                    metaDescription: 'meta_description',
                    customHead: 'custom_head',
                    bodyContent: 'body_content',
                    customCss: 'custom_css',
                    customJs: 'custom_js',
                    robotsTxt: 'robots_txt',
                    readmeMd: 'readme_md',
                };
                for (const [src, dst] of Object.entries(fieldMap)) {
                    if (updates.config[src] !== undefined) cfgUpdates[dst] = updates.config[src];
                }
                if (updates.config.extraJson !== undefined) cfgUpdates.extra_json = updates.config.extraJson;
                if (updates.config.variables !== undefined) {
                    cfgUpdates.variables_json = Object.keys(updates.config.variables || {}).length > 0
                        ? JSON.stringify(updates.config.variables)
                        : null;
                }
                await cfg.update(cfgUpdates, { transaction: tx });
            }
        }

        await tx.commit();
        require('../middleware/siteRenderer').invalidateCache();
        return await getSite(siteId);
    } catch (err) {
        await tx.rollback();
        throw err;
    }
}

async function deleteSite(siteId) {
    const site = await models.Site.findByPk(siteId);
    if (!site) throw new NotFoundError('Site');

    const tx = await getSequelize().transaction();
    try {
        await models.SiteDeployment.destroy({ where: { site_id: siteId }, transaction: tx });
        await models.SiteFile.destroy({ where: { site_id: siteId }, transaction: tx });
        await models.SiteConfig.destroy({ where: { site_id: siteId }, transaction: tx });
        await models.FlagAccessToken.destroy({ where: { site_id: siteId }, transaction: tx });
        await site.destroy({ transaction: tx });

        const uploadDir = path.join(config.uploads.sitesDir, siteId);
        if (fs.existsSync(uploadDir)) fs.rmSync(uploadDir, { recursive: true, force: true });

        await tx.commit();
        await siteDeployer.applyDeployments();
        require('../middleware/siteRenderer').invalidateCache();
        logger.info(`Site supprimé: ${siteId}`);
        return { success: true };
    } catch (err) {
        await tx.rollback();
        throw err;
    }
}

async function uploadArchive(siteId, archiveFile) {
    const site = await models.Site.findByPk(siteId);
    if (!site) throw new NotFoundError('Site');
    if (site.mode !== 'upload') throw new ValidationError([{ field: 'mode', message: 'Site en mode config' }]);
    if (archiveFile.size > MAX_ARCHIVE_SIZE) throw new FileTooLargeError();

    const tx = await getSequelize().transaction();
    try {
        await models.SiteFile.destroy({ where: { site_id: siteId }, transaction: tx });

        const uploadDir = path.join(config.uploads.sitesDir, siteId);
        if (fs.existsSync(uploadDir)) fs.rmSync(uploadDir, { recursive: true, force: true });
        fs.mkdirSync(uploadDir, { recursive: true });

        const zip = new AdmZip(archiveFile.buffer);
        const entries = zip.getEntries();
        const files = [];

        for (const entry of entries) {
            if (entry.isDirectory) continue;
            if (!validateZipEntry(entry.entryName)) throw new ZipSlipDetectedError();
            if (entry.header.size > MAX_FILE_SIZE) throw new FileTooLargeError();

            const targetPath = path.join(uploadDir, entry.entryName);
            const targetDir = path.dirname(targetPath);
            if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });

            const content = entry.getData();
            fs.writeFileSync(targetPath, content);

            const sha256 = crypto.createHash('sha256').update(content).digest('hex');
            const mimeType = mime.lookup(entry.entryName) || 'application/octet-stream';

            const file = await models.SiteFile.create({
                site_id: siteId,
                path: '/' + entry.entryName.replace(/\\/g, '/'),
                content,
                mime_type: mimeType,
                size_bytes: content.length,
                sha256,
            }, { transaction: tx });
            files.push(file);
        }

        await tx.commit();
        logger.info(`Archive uploadée pour site ${siteId}: ${files.length} fichiers`);
        return { success: true, filesCount: files.length };
    } catch (err) {
        await tx.rollback();
        throw err;
    }
}

async function uploadFile(siteId, file) {
    const site = await models.Site.findByPk(siteId);
    if (!site) throw new NotFoundError('Site');
    if (site.mode !== 'upload') throw new ValidationError([{ field: 'mode', message: 'Site en mode config' }]);
    if (file.size > MAX_FILE_SIZE) throw new FileTooLargeError();

    const filePath = '/' + file.originalname;
    const existing = await models.SiteFile.findOne({ where: { site_id: siteId, path: filePath } });
    if (existing) await existing.destroy();

    const uploadDir = path.join(config.uploads.sitesDir, siteId);
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
    fs.writeFileSync(path.join(uploadDir, file.originalname), file.buffer);

    const sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');
    return models.SiteFile.create({
        site_id: siteId,
        path: filePath,
        content: file.buffer,
        mime_type: file.mimetype,
        size_bytes: file.size,
        sha256,
    });
}

async function deleteFile(siteId, fileId) {
    const file = await models.SiteFile.findOne({ where: { id: fileId, site_id: siteId } });
    if (!file) throw new NotFoundError('Fichier');

    const uploadDir = path.join(config.uploads.sitesDir, siteId);
    const fullPath = path.join(uploadDir, file.path);
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);

    await file.destroy();
    return { success: true };
}

async function deploySite(siteId, networkIds, domains) {
    const site = await models.Site.findByPk(siteId);
    if (!site) throw new NotFoundError('Site');
    if (!Array.isArray(networkIds) || networkIds.length === 0) {
        throw new ValidationError([{ field: 'networkIds', message: 'Au moins un réseau requis' }]);
    }

    const tx = await getSequelize().transaction();
    try {
        for (let i = 0; i < networkIds.length; i++) {
            const networkId = networkIds[i];
            let domain = domains?.[i] || `${site.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.lab`;
            domain = domain.trim().toLowerCase();

            if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/.test(domain)) {
                throw new ValidationError([{ field: `domains[${i}]`, message: `Domaine invalide: ${domain}` }]);
            }

            const existing = await models.SiteDeployment.findOne({
                where: { domain, deployed: true, site_id: { [Op.ne]: siteId } },
                transaction: tx,
            });
            if (existing) {
                throw new ValidationError([{ field: `domains[${i}]`, message: `Domaine ${domain} déjà utilisé` }]);
            }

            await models.SiteDeployment.upsert({
                site_id: siteId,
                network_id: networkId,
                domain,
                deployed: true,
                deployed_at: new Date(),
            }, { transaction: tx });
        }

        await tx.commit();
        require('../middleware/siteRenderer').invalidateCache();
        await siteDeployer.applyDeployments();
        logger.info(`Site ${siteId} déployé sur ${networkIds.length} réseau(x)`);
        return await getSite(siteId);
    } catch (err) {
        await tx.rollback();
        throw err;
    }
}

async function undeploySite(siteId, networkIds) {
    const site = await models.Site.findByPk(siteId);
    if (!site) throw new NotFoundError('Site');

    const tx = await getSequelize().transaction();
    try {
        const where = { site_id: siteId };
        if (Array.isArray(networkIds) && networkIds.length > 0) {
            where.network_id = { [Op.in]: networkIds };
        }

        await models.SiteDeployment.update({ deployed: false, deployed_at: null }, { where, transaction: tx });

        await tx.commit();
        require('../middleware/siteRenderer').invalidateCache();
        await siteDeployer.applyDeployments();
        return { success: true };
    } catch (err) {
        await tx.rollback();
        throw err;
    }
}

async function previewSite(siteId) {
    const site = await models.Site.findByPk(siteId, {
        include: [{ model: models.SiteConfig, as: 'config' }],
    });
    if (!site) throw new NotFoundError('Site');

    if (site.mode === 'upload') {
        const indexPath = path.join(config.uploads.sitesDir, siteId, site.entry_point || 'index.html');
        if (!fs.existsSync(indexPath)) {
            return { html: '<!DOCTYPE html><html><body><h1>Aucun contenu</h1></body></html>' };
        }
        return { html: fs.readFileSync(indexPath, 'utf-8') };
    }

    if (!site.template_id || !templateService.templateExists(site.template_id)) {
        return { html: '<!DOCTYPE html><html><body><h1>Template introuvable</h1></body></html>' };
    }

    const variables = parseVariables(site.config?.variables_json);
    const result = templateRenderer.renderEntry(site.template_id, variables);
    return { html: result.buffer.toString('utf-8') };
}

module.exports = {
    listSites,
    getSite,
    createSite,
    updateSite,
    deleteSite,
    uploadArchive,
    uploadFile,
    deleteFile,
    deploySite,
    undeploySite,
    previewSite,
};