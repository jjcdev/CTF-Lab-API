const { Op } = require('sequelize');
const models = require('../models');
const logger = require('../lib/logger');

/**
 * Recherche dans les sites fictifs déployés pour un challenge donné.
 * Utilise une recherche texte simple (LIKE) sur les titres, contenus et chemins de fichiers.
 */
async function searchOsintSites(challengeId, query, teamId = null) {
    if (!query || query.trim().length < 2) {
        return { query, results: [] };
    }

    const searchPattern = `%${query.trim()}%`;

    // 1. Trouver les déploiements liés à ce challenge (via configOverride)
    const deploymentWhere = challengeId 
        ? { deployed: true, config_override_json: { [Op.like]: `%${challengeId}%` } }
        : { deployed: true };

    const deployments = await models.SiteDeployment.findAll({
        where: deploymentWhere,
        include: [{
            model: models.Site,
            as: 'site', // Correspond exactement à l'alias défini dans models/index.js
            include: [
                { model: models.SiteConfig, as: 'config' },
                { model: models.SiteFile, as: 'files', attributes: ['id', 'path', 'mime_type'] }
            ]
        }]
    });

    const results = [];

    for (const dep of deployments) {
        const site = dep.site;
        if (!site) continue;

        // Recherche dans la config (mode config)
        if (site.mode === 'config' && site.config) {
            const cfg = site.config;
            const matchTitle = cfg.title && cfg.title.toLowerCase().includes(query.toLowerCase());
            const matchBody = cfg.body_content && cfg.body_content.toLowerCase().includes(query.toLowerCase());
            const matchExtra = cfg.extra_json && JSON.stringify(cfg.extra_json).toLowerCase().includes(query.toLowerCase());

            if (matchTitle || matchBody || matchExtra) {
                results.push({
                    type: 'site_config',
                    domain: dep.domain,
                    url: `http://${dep.domain}`,
                    title: cfg.title || site.name,
                    snippet: generateSnippet(cfg.body_content || cfg.title || '', query),
                    siteId: site.id
                });
            }
        }

        // Recherche dans les fichiers (mode upload)
        if (site.mode === 'upload' && site.files) {
            for (const file of site.files) {
                if (file.path.toLowerCase().includes(query.toLowerCase())) {
                    results.push({
                        type: 'site_file',
                        domain: dep.domain,
                        url: `http://${dep.domain}${file.path}`,
                        title: file.path.split('/').pop(),
                        snippet: `Fichier trouvé: ${file.path} (${file.mime_type})`,
                        siteId: site.id,
                        fileId: file.id
                    });
                }
            }
        }
    }

    // Limiter les résultats pour éviter le scraping massif
    return {
        query,
        total: results.length,
        results: results.slice(0, 50)
    };
}

/**
 * Génère un extrait de texte autour du terme de recherche
 */
function generateSnippet(text, query, maxLength = 150) {
    if (!text) return '';
    const lowerText = text.toLowerCase();
    const lowerQuery = query.toLowerCase();
    const index = lowerText.indexOf(lowerQuery);

    if (index === -1) {
        return text.substring(0, maxLength) + (text.length > maxLength ? '...' : '');
    }

    const start = Math.max(0, index - 50);
    const end = Math.min(text.length, index + lowerQuery.length + 50);
    let snippet = text.substring(start, end);

    if (start > 0) snippet = '...' + snippet;
    if (end < text.length) snippet = snippet + '...';

    // Nettoyer les sauts de ligne pour l'affichage
    return snippet.replace(/\s+/g, ' ').trim();
}

/**
 * Récupère le graphe de connaissances d'un site (relations entre pages)
 */
async function getOsintGraph(challengeId) {
    // Pour l'instant, on retourne une structure vide prête à être enrichie
    // Dans une V2, cela interrogerait une table 'site_relations'
    return {
        nodes: [],
        edges: []
    };
}

module.exports = {
    searchOsintSites,
    getOsintGraph
};