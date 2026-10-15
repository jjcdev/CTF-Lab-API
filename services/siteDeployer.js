const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const models = require('../models');
const config = require('../config');
const logger = require('../lib/logger');
const siteService = require('./siteService');
const flagAdminService = require('./flagAdminService');
const { NotFoundError } = require('../lib/errors');

// ============================================
// DÉPLOIEMENT
// ============================================

/**
 * Déploie un site sur un ou plusieurs réseaux
 */
async function deploySite({ siteId, networkIds, domain, configOverride, applyMode }) {
    const site = await models.Site.findByPk(siteId);
    if (!site) throw new NotFoundError('Site');

    // Vérifier nombre max par réseau
    for (const networkId of networkIds) {
        if (networkId === 'all') continue;

        const count = await models.SiteDeployment.count({
            where: { network_id: networkId, deployed: true },
        });
        if (count >= siteService.MAX_SITES_PER_NETWORK) {
            throw new Error(`Réseau ${networkId} a atteint le max de sites déployés (${siteService.MAX_SITES_PER_NETWORK})`);
        }
    }

    const results = [];

    for (const networkId of networkIds) {
        try {
            const result = await deployToNetwork(site, networkId, domain, configOverride, applyMode);
            results.push({ networkId, success: true, ...result });
        } catch (err) {
            logger.error(`Échec déploiement sur ${networkId}`, { error: err.message });
            results.push({ networkId, success: false, error: err.message });
        }
    }

    return { siteId, results };
}

/**
 * Déploie sur un réseau spécifique
 */
async function deployToNetwork(site, networkId, domain, configOverride, applyMode) {
    // 1. Générer le HTML final
    let html;
    if (site.mode === 'upload') {
        html = await getUploadedHtml(site);
    } else {
        const siteWithConfig = await models.Site.findByPk(site.id, {
            include: [
                { model: models.SiteTemplate, as: 'template' },
                { model: models.SiteConfig, as: 'config' },
            ],
        });
        html = siteService.renderSiteFromConfig(siteWithConfig);
    }

    // 2. Injecter le token d'accès au flag si challenge associé
    // (Le challenge_id sera stocké dans configOverride ou détecté automatiquement)
    const challengeId = configOverride?.challengeId;
    if (challengeId) {
        html = await injectFlagToken(html, site, networkId, challengeId);
    }

    // 3. Générer les fichiers supplémentaires (robots.txt, data.json, README.md)
    const extraFiles = await getExtraFiles(site);

    // 4. Déployer physiquement dans le conteneur Nginx
    await deployToNginxContainer(networkId, domain, html, site.entry_point, extraFiles);

    // 5. Enregistrer en BDD
    const [deployment, created] = await models.SiteDeployment.findOrCreate({
        where: { site_id: site.id, network_id: networkId },
        defaults: {
            domain,
            deployed: true,
            deployed_at: new Date(),
            config_override_json: configOverride || null,
        },
    });

    if (!created) {
        await deployment.update({
            domain,
            deployed: true,
            deployed_at: new Date(),
            config_override_json: configOverride || null,
        });
    }

    logger.info(`Site ${site.id} déployé sur ${networkId} (domaine: ${domain})`);

    return {
        domain,
        deployedAt: deployment.deployed_at,
        applyMode,
    };
}

/**
 * Récupère le HTML d'un site en mode upload
 */
async function getUploadedHtml(site) {
    const entryFile = await models.SiteFile.findOne({
        where: { site_id: site.id, path: '/' + site.entry_point },
    });

    if (!entryFile) {
        return `<html><body><h1>Entry point '${site.entry_point}' introuvable</h1></body></html>`;
    }

    return entryFile.content.toString('utf-8');
}

/**
 * Récupère les fichiers supplémentaires (robots.txt, data.json, README.md)
 */
async function getExtraFiles(site) {
    const extras = {};

    if (site.mode === 'config') {
        const cfg = await models.SiteConfig.findOne({ where: { site_id: site.id } });
        if (cfg) {
            if (cfg.robots_txt) extras['/robots.txt'] = cfg.robots_txt;
            if (cfg.extra_json) extras['/data.json'] = typeof cfg.extra_json === 'string'
                ? cfg.extra_json
                : JSON.stringify(cfg.extra_json);
            if (cfg.readme_md) extras['/README.md'] = cfg.readme_md;
        }
    } else {
        // Mode upload : chercher ces fichiers dans l'archive
        const specialPaths = ['/robots.txt', '/data.json', '/README.md'];
        for (const p of specialPaths) {
            const file = await models.SiteFile.findOne({
                where: { site_id: site.id, path: p },
            });
            if (file) {
                extras[p] = file.content.toString('utf-8');
            }
        }
    }

    return extras;
}

/**
 * Injecte le token d'accès au flag dans le HTML
 */
async function injectFlagToken(html, site, networkId, challengeId) {
    // Extraire le numéro de binôme depuis le networkId (net-binome-01 → 01)
    const match = networkId.match(/net-binome-(\d+)/);
    if (!match) {
        logger.warn(`Impossible d'extraire le numéro de binôme de ${networkId}`);
        return html;
    }
    const binomeNum = match[1];
    const teamId = `team-${binomeNum.padStart(2, '0')}`;

    // Vérifier que l'équipe existe
    const team = await models.Team.findOne({ where: { id: teamId } });
    if (!team) {
        logger.warn(`Équipe ${teamId} non trouvée, token non injecté`);
        return html;
    }

    // Générer ou récupérer le token d'accès
    const token = await flagAdminService.getOrCreateFlagAccessToken(teamId, challengeId, site.id);

    // Injection du <meta> dans <head>
    const metaTag = `<meta name="ctf-token" content="${token}" data-challenge-id="${challengeId}" data-team-id="${teamId}">`;

    if (html.includes('</head>')) {
        html = html.replace('</head>', `${metaTag}\n</head>`);
    } else {
        html = `${metaTag}\n${html}`;
    }

    // Injection du script de récupération du flag
    const flagScript = `
<script>
(function() {
    var tokenMeta = document.querySelector('meta[name="ctf-token"]');
    if (!tokenMeta) return;
    var token = tokenMeta.content;
    var challengeId = tokenMeta.dataset.challengeId;

    fetch('/api/v1/challenges/' + challengeId + '/flag', {
        headers: {'X-CTF-Token': token}
    })
    .then(function(r) { return r.json(); })
    .then(function(data) {
        if (data.success) {
            window.CTF_FLAG = data.flag;
            console.log('[CTF] Flag dynamique chargé');
        }
    })
    .catch(function(err) {
        console.error('[CTF] Erreur chargement flag:', err);
    });
})();
</script>`;

    if (html.includes('</body>')) {
        html = html.replace('</body>', `${flagScript}\n</body>`);
    } else {
        html += flagScript;
    }

    return html;
}

/**
 * Déploie physiquement dans le conteneur Nginx
 * Utilise docker cp + docker exec nginx -s reload
 */
async function deployToNginxContainer(networkId, domain, html, entryPoint, extraFiles) {
    // Déterminer le nom du conteneur Nginx pour ce réseau
    // Convention : ctf-target-XX ou ctf-nginx-XX
    const match = networkId.match(/net-binome-(\d+)/);
    if (!match) {
        logger.warn(`Déploiement simulé (réseau non standard: ${networkId})`);
        return;
    }
    const binomeNum = match[1].padStart(2, '0');
    const containerName = `ctf-target-${binomeNum}`;

    // Vérifier que le conteneur existe et tourne
    try {
        execSync(`docker inspect ${containerName}`, { stdio: 'ignore' });
    } catch (err) {
        logger.warn(`Conteneur ${containerName} non trouvé, déploiement simulé`);
        return;
    }

    // Créer un dossier temporaire pour les fichiers
    const tmpDir = path.join(config.paths.root, '.tmp', `deploy-${Date.now()}`);
    fs.mkdirSync(tmpDir, { recursive: true });

    try {
        // Écrire le HTML principal
        const htmlPath = path.join(tmpDir, entryPoint);
        fs.mkdirSync(path.dirname(htmlPath), { recursive: true });
        fs.writeFileSync(htmlPath, html);

        // Écrire les fichiers supplémentaires
        for (const [filePath, content] of Object.entries(extraFiles)) {
            const fullPath = path.join(tmpDir, filePath);
            fs.mkdirSync(path.dirname(fullPath), { recursive: true });
            fs.writeFileSync(fullPath, content);
        }

        // Copier dans le conteneur
        execSync(`docker cp ${tmpDir}/. ${containerName}:/usr/share/nginx/html/`, { stdio: 'ignore' });

        // Générer la config Nginx pour ce domaine
        const nginxConfig = generateNginxConfig(domain);
        const nginxConfPath = `/etc/nginx/conf.d/${domain.replace(/\./g, '_')}.conf`;
        const tmpConfPath = path.join(tmpDir, 'nginx.conf');
        fs.writeFileSync(tmpConfPath, nginxConfig);
        execSync(`docker cp ${tmpConfPath} ${containerName}:${nginxConfPath}`, { stdio: 'ignore' });

        // Reload Nginx
        execSync(`docker exec ${containerName} nginx -s reload`, { stdio: 'ignore' });

        logger.info(`Déploiement physique OK: ${domain} sur ${containerName}`);
    } finally {
        // Nettoyage
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
}

/**
 * Génère la config Nginx pour un domaine
 */
function generateNginxConfig(domain) {
    return `server {
    listen 80;
    server_name ${domain};
    root /usr/share/nginx/html;
    index index.html;

    location / {
        try_files $uri $uri/ =404;
    }

    # Proxy vers l'API pour les flags dynamiques
    location /api/ {
        proxy_pass http://192.168.1.100:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-CTF-Token $http_x_ctf_token;
    }
}`;
}

/**
 * Undéploye un site d'un réseau
 */
async function undeploySite({ siteId, networkIds }) {
    const site = await models.Site.findByPk(siteId);
    if (!site) throw new NotFoundError('Site');

    const results = [];

    for (const networkId of networkIds) {
        try {
            const deployment = await models.SiteDeployment.findOne({
                where: { site_id: siteId, network_id: networkId },
            });

            if (deployment) {
                // Supprimer les fichiers du conteneur
                await removeFromNginxContainer(networkId, deployment.domain);

                await deployment.update({ deployed: false });
                results.push({ networkId, success: true });
            } else {
                results.push({ networkId, success: true, message: 'Non déployé' });
            }
        } catch (err) {
            results.push({ networkId, success: false, error: err.message });
        }
    }

    return { siteId, results };
}

/**
 * Supprime les fichiers d'un domaine du conteneur Nginx
 */
async function removeFromNginxContainer(networkId, domain) {
    const match = networkId.match(/net-binome-(\d+)/);
    if (!match) return;

    const binomeNum = match[1].padStart(2, '0');
    const containerName = `ctf-target-${binomeNum}`;

    try {
        execSync(`docker inspect ${containerName}`, { stdio: 'ignore' });

        // Supprimer la config Nginx
        const nginxConfPath = `/etc/nginx/conf.d/${domain.replace(/\./g, '_')}.conf`;
        execSync(`docker exec ${containerName} rm -f ${nginxConfPath}`, { stdio: 'ignore' });
        execSync(`docker exec ${containerName} nginx -s reload`, { stdio: 'ignore' });

        logger.info(`Site retiré de ${containerName} (domaine: ${domain})`);
    } catch (err) {
        logger.warn(`Impossible de retirer de ${containerName}: ${err.message}`);
    }
}

module.exports = {
    deploySite,
    undeploySite,
    deployToNetwork,
    injectFlagToken,
    generateNginxConfig,
};