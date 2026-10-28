const { execSync } = require('child_process');
const { Op } = require('sequelize');

const models = require('../models');
const config = require('../config');
const logger = require('../lib/logger');
const { generateId, PREFIXES } = require('../lib/ids');
const { NotFoundError } = require('../lib/errors');

/**
 * Récupère la map réseau via ARP + DHCP leases
 */
async function getNetworkMap() {
    const interfaceName = process.env.CTF_NET_INTERFACE || 'wlan0';

    // 1. Récupérer la table ARP
    let arpEntries = [];
    try {
        const output = execSync(`ip neighbor show dev ${interfaceName}`, { encoding: 'utf-8' });
        arpEntries = output.split('\n')
            .filter(line => line.trim())
            .map(line => {
                const parts = line.split(/\s+/);
                return {
                    ip: parts[0],
                    mac: parts[2] !== 'FAILED' ? parts[2] : null,
                    state: parts[4] || 'UNKNOWN',
                };
            })
            .filter(e => e.mac && e.state === 'REACHABLE');
    } catch (err) {
        logger.warn('Impossible de lire ARP', { error: err.message });
    }

    // 2. Récupérer les baux DHCP
    let leases = [];
    try {
        const output = execSync('cat /var/lib/misc/dnsmasq.leases 2>/dev/null || true', { encoding: 'utf-8' });
        leases = output.split('\n')
            .filter(line => line.trim())
            .map(line => {
                const parts = line.split(/\s+/);
                return {
                    timestamp: parts[0],
                    mac: parts[1],
                    ip: parts[2],
                    hostname: parts[3],
                };
            });
    } catch (err) {
        logger.warn('Impossible de lire leases DHCP', { error: err.message });
    }

    // 3. Corréler avec les équipes
    const macToTeam = await buildMacToTeamMap();

    // 4. Construire la map
    const map = arpEntries.map(entry => {
        const lease = leases.find(l => l.mac === entry.mac);
        const teamInfo = macToTeam[entry.mac];

        return {
            ip: entry.ip,
            mac: entry.mac,
            teamId: teamInfo?.teamId || null,
            teamName: teamInfo?.teamName || null,
            username: teamInfo?.username || null,
            hostname: lease?.hostname || null,
            status: entry.state.toLowerCase(),
            lastSeen: new Date().toISOString(),
        };
    });

    return map;
}

/**
 * Construit une map MAC → team/user
 */
async function buildMacToTeamMap() {
    // Pour l'instant, on associe via team_members + IP connue
    // Dans un déploiement réel, on aurait une table mac_addresses liée aux teams
    const map = {};

    // Récupérer toutes les équipes et leurs membres
    const teams = await models.Team.findAll({
        where: { dissolved_at: null },
        include: [{
            model: models.User,
            as: 'members',
            attributes: ['id', 'username'],
            through: { attributes: [] },
        }],
    });

    // Associer team-01 → 10.0.1.2 (terminal), etc.
    for (const team of teams) {
        const match = team.id.match(/team-(\d+)/);
        if (match) {
            const num = match[1].padStart(2, '0');
            // On pourrait stocker les MAC dans une table dédiée
            // Pour l'instant, on note juste l'info équipe
            map[`team-${num}`] = {
                teamId: team.id,
                teamName: team.name,
                members: team.members.map(m => m.username),
            };
        }
    }

    return map;
}

/**
 * Liste les MAC bannies
 */
async function listBannedMacs() {
    const bans = await models.BannedMac.findAll({
        include: [{
            model: models.User,
            as: 'banner',
            attributes: ['username'],
        }],
        order: [['banned_at', 'DESC']],
    });

    return bans.map(b => ({
        id: b.id,
        mac: b.mac_address,
        reason: b.reason,
        bannedAt: b.banned_at,
        bannedBy: b.banner?.username,
    }));
}

/**
 * Bannit une adresse MAC
 */
async function banMac(macAddress, reason, adminUserId) {
    const mac = macAddress.toUpperCase();

    const existing = await models.BannedMac.findOne({ where: { mac_address: mac } });
    if (existing) {
        return { id: existing.id, mac, alreadyBanned: true };
    }

    const ban = await models.BannedMac.create({
        id: generateId(PREFIXES.BANNED_MAC),
        mac_address: mac,
        reason,
        banned_by: adminUserId,
    });

    await models.SecurityLog.create({
        type: 'MAC_BANNED',
        severity: 'high',
        mac_address: mac,
        message: `MAC ${mac} bannie`,
        metadata_json: { reason, adminUserId },
    });

    logger.security(`MAC bannie: ${mac}`, { reason, adminUserId });
    return { id: ban.id, mac, bannedAt: ban.banned_at };
}

async function unbanMac(macAddress, adminUserId) {
    const mac = macAddress.toUpperCase();
    const ban = await models.BannedMac.findOne({ where: { mac_address: mac } });
    if (!ban) throw new NotFoundError('MAC non bannie');

    await ban.destroy();

    await models.SecurityLog.create({
        type: 'MAC_UNBANNED',
        severity: 'medium',
        mac_address: mac,
        message: `MAC ${mac} débannie`,
        metadata_json: { adminUserId },
    });

    logger.security(`MAC débannie: ${mac}`, { adminUserId });
    return { success: true };
}

/**
 * Débannit une adresse MAC
 */
async function unbanMac(macAddress, adminUserId) {
    const mac = macAddress.toUpperCase();

    const ban = await models.BannedMac.findOne({
        where: { mac_address: mac },
    });
    if (!ban) throw new NotFoundError('MAC non bannie');

    await ban.destroy();

    // Supprimer la règle iptables
    try {
        execSync(`iptables -D INPUT -m mac --mac-source ${mac} -j DROP`, { stdio: 'ignore' });
        execSync(`iptables -D FORWARD -m mac --mac-source ${mac} -j DROP`, { stdio: 'ignore' });
        logger.info(`Règle iptables supprimée pour ${mac}`);
    } catch (err) {
        logger.warn('Erreur suppression iptables', { mac, error: err.message });
    }

    await models.SecurityLog.create({
        type: 'MAC_UNBANNED',
        severity: 'medium',
        mac_address: mac,
        message: `MAC ${mac} débannie`,
        metadata_json: { adminUserId },
    });

    logger.security(`MAC débannie: ${mac}`, { adminUserId });

    return { success: true };
}

module.exports = {
    getNetworkMap,
    listBannedMacs,
    banMac,
    unbanMac,
};