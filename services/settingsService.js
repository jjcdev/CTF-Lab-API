const { Setting } = require('../models');
const { getSequelize } = require('../config/database');
const logger = require('../lib/logger');

const DEFAULT_SETTINGS = {
    platformName: 'CTF-Lab',
    ctfState: 'paused',
    registrationOpen: 'true',
    scoreboardFrozen: 'false',
    maxMembersPerTeam: '4',
    rateLimitSeconds: '15',
    osint_default_mode: 'simulated',
    osint_allow_internet: 'false',
    osint_max_requests_per_team: '500',
    site_default_robots_txt: 'User-agent: *\nDisallow: /',
    site_auto_deploy: 'false',
    site_network_isolation_level: 'strict',
    auto_calc_levels: 'true',
    level_calculation_formula: 'dynamic',
    first_blood_bonus_points: '50',
    maintenance_message: 'La plateforme est en maintenance.',
    maintenance_until: ''
};

const ALLOWED_KEYS = Object.keys(DEFAULT_SETTINGS);

async function getAllSettings() {
    const settings = await Setting.findAll();
    const result = { ...DEFAULT_SETTINGS };
    settings.forEach(s => { result[s.key] = s.value; });
    return result;
}

async function isScoreboardFrozen() {
    const settings = await getAllSettings();
    return { frozen: settings.scoreboardFrozen === 'true' || settings.scoreboardFrozen === true };
}

async function updateSettings(updates, adminUserId) {
    const tx = await getSequelize().transaction();
    try {
        const validUpdates = {};
        const invalidKeys = [];

        for (const [key, value] of Object.entries(updates)) {
            if (ALLOWED_KEYS.includes(key)) {
                validUpdates[key] = String(value);
            } else {
                invalidKeys.push(key);
            }
        }

        if (invalidKeys.length > 0) {
            logger.warn(`Clés inconnues ignorées: ${invalidKeys.join(', ')}`, { adminUserId });
        }

        for (const [key, value] of Object.entries(validUpdates)) {
            await Setting.upsert({ key, value, updated_by: adminUserId }, { transaction: tx });
        }

        await tx.commit();
        logger.audit(`Paramètres mis à jour`, { adminUserId, updatedKeys: Object.keys(validUpdates) });
        return await getAllSettings();
    } catch (err) {
        await tx.rollback();
        logger.error('Échec mise à jour paramètres', { error: err.message });
        throw err;
    }
}

async function resetToDefaults(adminUserId) {
    const tx = await getSequelize().transaction();
    try {
        await Setting.destroy({ where: {}, transaction: tx });
        for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
            await Setting.create({ key, value, updated_by: adminUserId }, { transaction: tx });
        }
        await tx.commit();
        logger.audit(`Paramètres réinitialisés`, { adminUserId });
        return await getAllSettings();
    } catch (err) {
        await tx.rollback();
        throw err;
    }
}

module.exports = { getAllSettings, isScoreboardFrozen, updateSettings, resetToDefaults, DEFAULT_SETTINGS };