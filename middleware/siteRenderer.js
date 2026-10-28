const fs = require('fs');
const path = require('path');

const models = require('../models');
const config = require('../config');
const logger = require('../lib/logger');
const templateService = require('../services/templateService');
const templateRenderer = require('../services/templateRenderer');

const CACHE_TTL_MS = 10000;
const MAIN_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0']);
const MAIN_DOMAIN = (process.env.CTF_DOMAIN || 'ctf.local').toLowerCase();

let deploymentCache = new Map();
let cacheLoadedAt = 0;

async function loadDeployments() {
    const deployments = await models.SiteDeployment.findAll({
        where: { deployed: true },
        include: [{ model: models.Site, as: 'site' }],
    });
    const map = new Map();
    for (const dep of deployments) {
        if (!dep.site) continue;
        const domain = dep.domain.toLowerCase();
        map.set(domain, {
            site: dep.site,
            deployment: dep,
        });
    }
    deploymentCache = map;
    cacheLoadedAt = Date.now();
}

async function getDeploymentForHost(hostname) {
    if (Date.now() - cacheLoadedAt > CACHE_TTL_MS) {
        try {
            await loadDeployments();
        } catch (err) {
            logger.warn('Échec rechargement cache déploiements', { error: err.message });
        }
    }
    return deploymentCache.get(hostname.toLowerCase());
}

function invalidateCache() {
    deploymentCache = new Map();
    cacheLoadedAt = 0;
}

function shouldSkip(hostname) {
    if (!hostname) return true;
    const host = hostname.toLowerCase();
    if (MAIN_HOSTS.has(host)) return true;
    if (host === MAIN_DOMAIN) return true;
    if (host.startsWith('term-')) return true;
    return false;
}

function loadSiteConfig(site) {
    if (site.config && site.config.variables_json) {
        try {
            return typeof site.config.variables_json === 'string'
                ? JSON.parse(site.config.variables_json)
                : site.config.variables_json;
        } catch (err) {
            logger.warn('Variables JSON invalides pour site', { siteId: site.id, error: err.message });
        }
    }
    return {};
}

async function serveUploadSite(site, req, res) {
    const siteDir = path.join(config.uploads.sitesDir, site.id);
    if (!fs.existsSync(siteDir)) {
        return res.status(404).send('Site introuvable');
    }

    let requestedPath = decodeURIComponent(req.path || '/');
    if (requestedPath === '/') requestedPath = `/${site.entry_point || 'index.html'}`;
    if (requestedPath.includes('..') || requestedPath.includes('\0')) {
        return res.status(400).send('Chemin invalide');
    }

    const fullPath = path.join(siteDir, requestedPath);
    const realDir = fs.realpathSync(siteDir);
    const realPath = fs.existsSync(fullPath) ? fs.realpathSync(fullPath) : null;

    if (realPath && !realPath.startsWith(realDir + path.sep) && realPath !== realDir) {
        return res.status(403).send('Accès refusé');
    }

    if (realPath && fs.statSync(realPath).isFile()) {
        const mimeType = templateRenderer.getMimeType(requestedPath);
        res.set('Content-Type', mimeType);
        res.set('X-Content-Type-Options', 'nosniff');
        return fs.createReadStream(realPath).pipe(res);
    }

    const entryPointPath = path.join(siteDir, site.entry_point || 'index.html');
    if (fs.existsSync(entryPointPath)) {
        res.set('Content-Type', 'text/html; charset=utf-8');
        return fs.createReadStream(entryPointPath).pipe(res);
    }

    return res.status(404).send('Fichier introuvable');
}

function serveConfigSite(site, req, res) {
    if (!site.template_id) {
        return res.status(500).send('Site mal configuré: aucun template');
    }
    if (!templateService.templateExists(site.template_id)) {
        logger.error('Template introuvable pour site', { siteId: site.id, templateId: site.template_id });
        return res.status(500).send('Template introuvable');
    }

    try {
        const variables = loadSiteConfig(site);
        const result = templateRenderer.renderFile(site.template_id, req.path, variables);

        res.set('Content-Type', result.mimeType);
        res.set('X-Content-Type-Options', 'nosniff');
        if (result.mimeType.startsWith('text/html')) {
            res.set('Cache-Control', 'no-store');
        } else {
            res.set('Cache-Control', 'public, max-age=300');
        }
        return res.send(result.buffer);
    } catch (err) {
        logger.error('Erreur rendu template', { siteId: site.id, templateId: site.template_id, error: err.message });
        return res.status(500).send('Erreur de rendu');
    }
}

async function siteRenderer(req, res, next) {
    const hostname = req.hostname;
    if (shouldSkip(hostname)) return next();

    if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) return next();

    let deployment;
    try {
        deployment = await getDeploymentForHost(hostname);
    } catch (err) {
        logger.error('Erreur lookup déploiement', { hostname, error: err.message });
        return next();
    }

    if (!deployment) {
        logger.debug(`Aucun site pour hostname: ${hostname}`);
        return res.status(404).type('text/plain').send('Site introuvable');
    }

    const site = deployment.site;

    if (site.mode === 'upload') {
        return serveUploadSite(site, req, res);
    }

    return serveConfigSite(site, req, res);
}

siteRenderer.invalidateCache = invalidateCache;

module.exports = siteRenderer;