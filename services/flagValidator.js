const { createHash } = require('crypto');
const { Op } = require('sequelize');

const models = require('../models');
const logger = require('../lib/logger');
const { cacheGet, cacheSet, cacheDel } = require('../lib/redis');

/**
 * Valide un flag soumis contre la configuration du challenge
 * Supporte les flags statiques ET dynamiques
 *
 * @param {Object} challenge - Modèle Challenge complet
 * @param {string} submittedFlag - Flag soumis par l'utilisateur
 * @param {string} teamId - ID de l'équipe
 * @returns {Promise<{isValid: boolean, reason?: string}>}
 */
async function validateFlag(challenge, submittedFlag, teamId) {
    const flagConfig = challenge.flag_config_json;
    if (!flagConfig) {
        return { isValid: false, reason: 'Challenge sans flag configuré' };
    }

    try {
        if (flagConfig.type === 'static') {
            return validateStaticFlag(flagConfig, submittedFlag);
        }

        if (flagConfig.type === 'dynamic') {
            return await validateDynamicFlag(flagConfig, challenge, teamId, submittedFlag);
        }

        return { isValid: false, reason: 'Type de flag inconnu' };
    } catch (err) {
        logger.error('Erreur validation flag', { challengeId: challenge.id, error: err.message });
        return { isValid: false, reason: 'Erreur interne de validation' };
    }
}

/**
 * Validation flag statique
 */
function validateStaticFlag(flagConfig, submittedFlag) {
    const expected = flagConfig.value;
    const caseSensitive = flagConfig.caseSensitive !== false; // défaut true

    const isValid = caseSensitive
        ? submittedFlag === expected
        : submittedFlag.toLowerCase() === expected.toLowerCase();

    return { isValid };
}

/**
 * Validation flag dynamique
 */
async function validateDynamicFlag(flagConfig, challenge, teamId, submittedFlag) {
    // 1. Récupérer le flag actif pour cette équipe
    const activeFlag = await getActiveDynamicFlag(challenge.id, teamId);
    if (!activeFlag) {
        // Générer à la volée si pas encore généré
        const generated = await generateDynamicFlag(flagConfig, challenge, teamId);
        if (!generated) {
            return { isValid: false, reason: 'Impossible de générer le flag dynamique' };
        }
        return compareFlag(generated.flag_value, submittedFlag, flagConfig.caseSensitive);
    }

    return compareFlag(activeFlag.flag_value, submittedFlag, flagConfig.caseSensitive);
}

/**
 * Compare un flag avec gestion case-sensitive
 */
function compareFlag(expected, submitted, caseSensitive = true) {
    const isValid = caseSensitive
        ? submitted === expected
        : submitted.toLowerCase() === expected.toLowerCase();
    return { isValid };
}

/**
 * Récupère le flag dynamique actif pour une équipe
 */
async function getActiveDynamicFlag(challengeId, teamId) {
    // Cache Redis (5s)
    const cacheKey = `dflag:${challengeId}:${teamId}`;
    const cached = await cacheGet(cacheKey);
    if (cached) return cached;

    const flag = await models.DynamicFlag.findOne({
        where: {
            challenge_id: challengeId,
            team_id: teamId,
            is_active: true,
            [Op.or]: [
                { expires_at: null },
                { expires_at: { [Op.gt]: new Date() } },
            ],
        },
        order: [['generated_at', 'DESC']],
    });

    if (flag) {
        await cacheSet(cacheKey, flag, 5);
    }

    return flag;
}

/**
 * Génère un flag dynamique selon la configuration
 */
async function generateDynamicFlag(flagConfig, challenge, teamId) {
    const generator = flagConfig.generator || 'per_team';
    const template = flagConfig.template;
    const secret = flagConfig.secret || 'default_secret';

    let flagValue;

    switch (generator) {
        case 'per_team': {
            const hash = createHash('sha256')
                .update(`${teamId}:${challenge.id}:${secret}`)
                .digest('hex')
                .substring(0, 8);

            flagValue = template
                .replace(/%TEAM_SHORT%/g, teamId.replace('team-', ''))
                .replace(/%LEVEL%/g, challenge.calculated_level)
                .replace(/%HASH8%/g, hash);
            break;
        }

        case 'global': {
            const hash = createHash('sha256')
                .update(`global:${challenge.id}:${secret}`)
                .digest('hex')
                .substring(0, 8);

            flagValue = template
                .replace(/%LEVEL%/g, challenge.calculated_level)
                .replace(/%HASH8%/g, hash);
            break;
        }

        case 'time_rotating': {
            const intervalSeconds = flagConfig.validity?.durationSeconds || 3600;
            const period = Math.floor(Date.now() / 1000 / intervalSeconds);
            const hash = createHash('sha256')
                .update(`${challenge.id}:${period}:${secret}`)
                .digest('hex')
                .substring(0, 8);

            flagValue = template
                .replace(/%PERIOD%/g, period)
                .replace(/%HASH8%/g, hash);
            break;
        }

        default:
            logger.error(`Générateur inconnu: ${generator}`);
            return null;
    }

    // Stocker en BDD
    const expiresAt = flagConfig.validity?.durationSeconds
        ? new Date(Date.now() + flagConfig.validity.durationSeconds * 1000)
        : null;

    const flag = await models.DynamicFlag.create({
        challenge_id: challenge.id,
        team_id: generator === 'global' ? null : teamId,
        flag_value: flagValue,
        generation: 1,
        expires_at: expiresAt,
    });

    // Invalider le cache
    await cacheDel(`dflag:${challenge.id}:${teamId}`);

    return flag;
}

/**
 * Régénère un flag dynamique (admin)
 */
async function regenerateDynamicFlag(challengeId, teamId = null) {
    // Désactiver les flags actifs
    const where = { challenge_id: challengeId, is_active: true };
    if (teamId) where.team_id = teamId;

    await models.DynamicFlag.update(
        { is_active: false },
        { where }
    );

    // Invalider le cache
    const pattern = teamId
        ? `dflag:${challengeId}:${teamId}`
        : `dflag:${challengeId}:*`;
    await cacheDel(pattern);

    logger.info(`Flags dynamiques régénérés: challenge=${challengeId}, team=${teamId || 'all'}`);
}

/**
 * Génère les flags initiaux pour tous les challenges dynamiques
 * (appelé au démarrage du CTF)
 */
async function generateInitialDynamicFlags() {
    const challenges = await models.Challenge.findAll({
        where: { status: 'published' },
    });

    let count = 0;
    for (const challenge of challenges) {
        const config = challenge.flag_config_json;
        if (!config || config.type !== 'dynamic') continue;

        if (config.generator === 'global') {
            await generateDynamicFlag(config, challenge, null);
            count++;
        } else {
            // Générer pour toutes les équipes
            const teams = await models.Team.findAll({
                where: { dissolved_at: null },
            });
            for (const team of teams) {
                await generateDynamicFlag(config, challenge, team.id);
                count++;
            }
        }
    }

    logger.info(`${count} flags dynamiques initiaux générés`);
    return count;
}

module.exports = {
    validateFlag,
    regenerateDynamicFlag,
    generateInitialDynamicFlags,
    getActiveDynamicFlag,
    generateDynamicFlag,
};