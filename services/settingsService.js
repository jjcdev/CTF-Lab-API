const models = require('../models');
const logger = require('../lib/logger');
const { cacheDel } = require('../lib/redis');

/**
 * Récupère tous les settings sous forme d'objet clé-valeur
 */
async function getAllSettings() {
    const settings = await models.Setting.findAll();
    const result = {};

    for (const s of settings) {
        let value = s.value;

        // Conversion selon le type
        switch (s.type) {
            case 'number':
                value = parseFloat(value);
                break;
            case 'boolean':
                value = value === 'true';
                break;
            case 'json':
                try {
                    value = JSON.parse(value);
                } catch (err) {
                    logger.warn(`Setting JSON invalide: ${s.key}`);
                }
                break;
        }

        result[s.key] = value;
    }

    return result;
}

/**
 * Récupère un setting spécifique
 */
async function getSetting(key) {
    const setting = await models.Setting.findByPk(key);
    if (!setting) return null;

    let value = setting.value;
    switch (setting.type) {
        case 'number':
            value = parseFloat(value);
            break;
        case 'boolean':
            value = value === 'true';
            break;
        case 'json':
            try {
                value = JSON.parse(value);
            } catch (err) {
                logger.warn(`Setting JSON invalide: ${key}`);
            }
            break;
    }

    return value;
}

/**
 * Met à jour un ou plusieurs settings
 */
async function updateSettings(updates, adminUserId) {
    const results = {};

    for (const [key, value] of Object.entries(updates)) {
        const setting = await models.Setting.findByPk(key);
        if (!setting) {
            logger.warn(`Setting inconnu: ${key}`);
            continue;
        }

        // Conversion en string pour stockage
        let stringValue;
        switch (setting.type) {
            case 'number':
                stringValue = String(parseFloat(value));
                break;
            case 'boolean':
                stringValue = value ? 'true' : 'false';
                break;
            case 'json':
                stringValue = JSON.stringify(value);
                break;
            default:
                stringValue = String(value);
        }

        await setting.update({
            value: stringValue,
            updated_by: adminUserId,
        });

        results[key] = value;

        logger.audit(`Setting mis à jour: ${key} = ${stringValue}`, {
            adminUserId,
        });
    }

    // Invalider le cache scoreboard si ctfState ou scoreboardFrozen changé
    if (updates.ctfState !== undefined || updates.scoreboardFrozen !== undefined) {
        await cacheDel('scoreboard:mountain');
        await cacheDel('scoreboard:leaderboard');
    }

    return results;
}

/**
 * Vérifie si le scoreboard est gelé
 * Retourne { frozen: boolean, frozenAt: timestamp | null }
 */
async function isScoreboardFrozen() {
    const settings = await getAllSettings();

    // 1. Freeze manuel
    if (settings.scoreboardFrozen) {
        return { frozen: true, frozenAt: new Date().toISOString() };
    }

    // 2. Freeze automatique basé sur eventEnd
    if (settings.eventEnd && settings.freezeBeforeEndSeconds) {
        const eventEnd = new Date(settings.eventEnd);
        const now = new Date();
        const freezeThreshold = new Date(eventEnd.getTime() - settings.freezeBeforeEndSeconds * 1000);

        if (now >= freezeThreshold) {
            return { frozen: true, frozenAt: freezeThreshold.toISOString() };
        }
    }

    return { frozen: false, frozenAt: null };
}

/**
 * Active le mode maintenance
 */
async function enableMaintenance(durationSeconds, message) {
    const until = new Date(Date.now() + durationSeconds * 1000);

    await updateSettings({
        maintenance_mode: true,
        maintenance_until: until.toISOString(),
        maintenance_message: message,
    });

    logger.audit(`Maintenance activée pour ${durationSeconds}s`, { message });

    return { until, message };
}

/**
 * Désactive le mode maintenance
 */
async function disableMaintenance() {
    await updateSettings({
        maintenance_mode: false,
        maintenance_until: '',
        maintenance_message: '',
    });

    logger.audit('Maintenance désactivée');
}

module.exports = {
    getAllSettings,
    getSetting,
    updateSettings,
    isScoreboardFrozen,
    enableMaintenance,
    disableMaintenance,
};