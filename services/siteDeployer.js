const fs = require('fs');
const path = require('path');
const { execSync, spawn } = require('child_process');

const models = require('../models');
const config = require('../config');
const logger = require('../lib/logger');

const CADDY_CONFIG_PATH = path.join(config.paths.root, 'Caddyfile');
const BACKEND_PORT = config.port || 3000;
const SITES_START = '# BEGIN ctf-sites';
const SITES_END = '# END ctf-sites';

function sanitizeDomain(domain) {
    if (!domain || typeof domain !== 'string') return null;
    const cleaned = domain.trim().toLowerCase();
    if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/.test(cleaned)) {
        return null;
    }
    if (cleaned.length > 253) return null;
    return cleaned;
}

async function generateCaddyConfig() {
    let baseConfig = '';

    if (fs.existsSync(CADDY_CONFIG_PATH)) {
        baseConfig = fs.readFileSync(CADDY_CONFIG_PATH, 'utf-8');
        const markerRegex = new RegExp(`\\n?${SITES_START}[\\s\\S]*?${SITES_END}\\n?`, 'g');
        baseConfig = baseConfig.replace(markerRegex, '').trim();
    }

    if (!baseConfig) {
        baseConfig = `{
    admin off
    auto_https off
}

ctf.local {
    reverse_proxy localhost:${BACKEND_PORT}
}
`;
    }

    const deployments = await models.SiteDeployment.findAll({ where: { deployed: true } });

    let siteBlocks = `\n\n${SITES_START}\n`;
    const seen = new Set();

    for (const dep of deployments) {
        const domain = sanitizeDomain(dep.domain);
        if (!domain) {
            logger.warn(`Domaine invalide ignoré: ${dep.domain}`);
            continue;
        }
        if (seen.has(domain)) {
            logger.warn(`Domaine dupliqué ignoré: ${domain}`);
            continue;
        }
        seen.add(domain);

        siteBlocks += `${domain} {
    reverse_proxy localhost:${BACKEND_PORT}
}

`;
    }

    siteBlocks += `${SITES_END}\n`;

    return baseConfig + siteBlocks;
}

function tryReloadCaddy() {
    try {
        execSync(`caddy validate --config "${CADDY_CONFIG_PATH}"`, { stdio: 'pipe' });
    } catch (err) {
        logger.error('Configuration Caddy invalide', { error: err.message });
        return false;
    }

    try {
        execSync(`caddy reload --config "${CADDY_CONFIG_PATH}" --address localhost:2019`, { stdio: 'pipe' });
        logger.info('Caddy rechargé');
        return true;
    } catch (reloadErr) {
        logger.warn('caddy reload indisponible, tentative de redémarrage', { error: reloadErr.message });
        return restartCaddy();
    }
}

function restartCaddy() {
    try {
        const pidFile = path.join(config.paths.run, 'caddy.pid');
        if (fs.existsSync(pidFile)) {
            const pid = parseInt(fs.readFileSync(pidFile, 'utf-8').trim(), 10);
            if (pid) {
                try { process.kill(pid, 'SIGTERM'); } catch (e) { /* déjà mort */ }
            }
        }

        try { execSync('sleep 1'); } catch (e) { /* ignore */ }

        const logFile = path.join(config.logs.dir, 'caddy.log');
        const fd = fs.openSync(logFile, 'a');
        const child = spawn('caddy', ['run', '--config', CADDY_CONFIG_PATH], {
            detached: true,
            stdio: ['ignore', fd, fd],
        });
        child.unref();
        if (!fs.existsSync(path.dirname(pidFile))) fs.mkdirSync(path.dirname(pidFile), { recursive: true });
        fs.writeFileSync(pidFile, String(child.pid));
        logger.info('Caddy redémarré', { pid: child.pid });
        return true;
    } catch (err) {
        logger.error('Échec redémarrage Caddy', { error: err.message });
        return false;
    }
}

async function applyDeployments() {
    try {
        const caddyConfig = await generateCaddyConfig();
        fs.writeFileSync(CADDY_CONFIG_PATH, caddyConfig);
        tryReloadCaddy();
        return { success: true, configPath: CADDY_CONFIG_PATH };
    } catch (err) {
        logger.error('Échec application déploiements', { error: err.message });
        throw err;
    }
}

async function getDeploymentStatus() {
    const deployments = await models.SiteDeployment.findAll({
        include: [{ model: models.Site, as: 'site', attributes: ['id', 'name', 'mode'] }],
    });
    return deployments.map(d => ({
        id: d.id,
        siteId: d.site_id,
        siteName: d.site?.name,
        networkId: d.network_id,
        domain: d.domain,
        deployed: d.deployed,
        deployedAt: d.deployed_at,
    }));
}

module.exports = { generateCaddyConfig, applyDeployments, getDeploymentStatus };