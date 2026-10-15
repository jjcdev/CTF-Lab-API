const { createHash, randomBytes } = require('crypto');
const { Op } = require('sequelize');

const models = require('../models');
const logger = require('../lib/logger');
const { cacheDel, cacheDelPattern } = require('../lib/redis');
const { NotFoundError } = require('../lib/errors');
const constants = require('../lib/constants');

// ============================================
// RÉGÉNÉRATION DE FLAGS
// ============================================

/**
 * Régénère les flags dynamiques d'un challenge
 * @param {string} challengeId
 * @param {Object} options
 * @param {string} options.targetMode - 'all' | 'selected' | 'single'
 * @param {Array<string>} options.teamIds - Si targetMode = 'selected'
 * @param {string} options.teamId - Si targetMode = 'single'
 * @param {string} options.applyMode - 'live_update' | 'restart_challenge'
 * @param {string} options.adminUserId - ID de l'admin
 */
async function regenerateFlags({ challengeId, targetMode, teamIds, teamId, applyMode, adminUserId }) {
    const challenge = await models.Challenge.findByPk(challengeId);
    if (!challenge) throw new NotFoundError('Challenge');

    const flagConfig = challenge.flag_config_json;
    if (!flagConfig || flagConfig.type !== 'dynamic') {
        throw new Error('Ce challenge n\'a pas de flag dynamique');
    }

    // Déterminer les équipes cibles
    let targets = [];
    if (targetMode === 'all') {
        const teams = await models.Team.findAll({ where: { dissolved_at: null } });
        targets = teams.map(t => t.id);
    } else if (targetMode === 'selected' && Array.isArray(teamIds)) {
        targets = teamIds;
    } else if (targetMode === 'single' && teamId) {
        targets = [teamId];
    } else {
        throw new Error('targetMode invalide');
    }

    const results = [];

    for (const tid of targets) {
        try {
            const newFlag = await regenerateFlagForTeam(challenge, flagConfig, tid);
            results.push({ teamId: tid, flag: newFlag.flag_value, success: true });
        } catch (err) {
            results.push({ teamId: tid, success: false, error: err.message });
        }
    }

    // Journaliser la modification admin
    await models.AdminModification.create({
        admin_user_id: adminUserId,
        action_type: 'FLAG_REGENERATED',
        target_type: 'challenge',
        target_id: challengeId,
        details_json: {
            targetMode,
            teamsAffected: targets.length,
            applyMode,
        },
        apply_mode: applyMode,
    });

    // Invalider le cache
    await cacheDelPattern(`dflag:${challengeId}:*`);

    logger.security(`Flags régénérés: challenge ${challengeId}, mode=${targetMode}, count=${targets.length}`, {
        adminUserId,
    });

    // Si restart_challenge, notifier les équipes concernées
    if (applyMode === 'restart_challenge') {
        const notificationService = require('./notificationService');
        for (const tid of targets) {
            // Récupérer les membres de l'équipe
            const members = await models.TeamMember.findAll({ where: { team_id: tid } });
            for (const m of members) {
                await notificationService.create({
                    userId: m.user_id,
                    type: 'CHALLENGE_RESET',
                    title: 'Challenge réinitialisé',
                    message: `Le challenge "${challenge.title}" a été réinitialisé par l'admin.`,
                    severity: 'warning',
                    payload: { challengeId },
                });
            }
        }
    }

    return {
        challengeId,
        regeneratedCount: results.filter(r => r.success).length,
        results,
    };
}

/**
 * Régénère le flag pour une équipe spécifique
 */
async function regenerateFlagForTeam(challenge, flagConfig, teamId) {
    // Désactiver les anciens flags
    await models.DynamicFlag.update(
        { is_active: false },
        { where: { challenge_id: challenge.id, team_id: teamId, is_active: true } }
    );

    // Déterminer le numéro de génération
    const lastGen = await models.DynamicFlag.max('generation', {
        where: { challenge_id: challenge.id, team_id: teamId },
    });
    const newGeneration = (lastGen || 0) + 1;

    // Générer le nouveau flag
    const generator = flagConfig.generator || 'per_team';
    const template = flagConfig.template;
    const secret = flagConfig.secret || 'default_secret';

    let flagValue;

    switch (generator) {
        case 'per_team': {
            const hash = createHash('sha256')
                .update(`${teamId}:${challenge.id}:${secret}:gen${newGeneration}`)
                .digest('hex')
                .substring(0, 8);

            flagValue = template
                .replace(/%TEAM_SHORT%/g, teamId.replace('team-', ''))
                .replace(/%LEVEL%/g, challenge.calculated_level)
                .replace(/%HASH8%/g, hash)
                .replace(/%GEN%/g, newGeneration);
            break;
        }

        case 'global': {
            const hash = createHash('sha256')
                .update(`global:${challenge.id}:${secret}:gen${newGeneration}`)
                .digest('hex')
                .substring(0, 8);

            flagValue = template
                .replace(/%LEVEL%/g, challenge.calculated_level)
                .replace(/%HASH8%/g, hash)
                .replace(/%GEN%/g, newGeneration);
            break;
        }

        case 'time_rotating': {
            const intervalSeconds = flagConfig.validity?.durationSeconds || 3600;
            const period = Math.floor(Date.now() / 1000 / intervalSeconds);
            const hash = createHash('sha256')
                .update(`${challenge.id}:${period}:${secret}:gen${newGeneration}`)
                .digest('hex')
                .substring(0, 8);

            flagValue = template
                .replace(/%PERIOD%/g, period)
                .replace(/%HASH8%/g, hash)
                .replace(/%GEN%/g, newGeneration);
            break;
        }

        default:
            throw new Error(`Générateur inconnu: ${generator}`);
    }

    // Durée de validité
    const expiresAt = flagConfig.validity?.durationSeconds
        ? new Date(Date.now() + flagConfig.validity.durationSeconds * 1000)
        : null;

    // Créer le nouveau flag
    const newFlag = await models.DynamicFlag.create({
        challenge_id: challenge.id,
        team_id: generator === 'global' ? null : teamId,
        flag_value: flagValue,
        generation: newGeneration,
        expires_at: expiresAt,
        is_active: true,
    });

    // Révoquer les anciens tokens d'accès
    await models.FlagAccessToken.update(
        { revoked: true },
        {
            where: {
                challenge_id: challenge.id,
                team_id: teamId,
                revoked: false,
            },
        }
    );

    return newFlag;
}

/**
 * Récupère ou crée un token d'accès au flag pour un site/équipe/challenge
 */
async function getOrCreateFlagAccessToken(teamId, challengeId, siteId) {
    // Chercher un token actif non expiré
    const existing = await models.FlagAccessToken.findOne({
        where: {
            team_id: teamId,
            challenge_id: challengeId,
            site_id: siteId,
            revoked: false,
            expires_at: { [Op.gt]: new Date() },
        },
        order: [['created_at', 'DESC']],
    });

    if (existing) return existing.token;

    // Révoquer les anciens tokens pour ce triplet
    await models.FlagAccessToken.update(
        { revoked: true },
        {
            where: {
                team_id: teamId,
                challenge_id: challengeId,
                site_id: siteId,
                revoked: false,
            },
        }
    );

    // Créer un nouveau token
    const token = 'ftok_' + randomBytes(24).toString('base64url');
    const expiresAt = new Date(Date.now() + constants.EXPIRY.flagAccessToken * 1000);

    await models.FlagAccessToken.create({
        team_id: teamId,
        challenge_id: challengeId,
        site_id: siteId,
        token,
        expires_at: expiresAt,
    });

    return token;
}

/**
 * Liste les flags dynamiques générés pour un challenge
 */
async function listDynamicFlags(challengeId) {
    const challenge = await models.Challenge.findByPk(challengeId);
    if (!challenge) throw new NotFoundError('Challenge');

    const flags = await models.DynamicFlag.findAll({
        where: { challenge_id: challengeId },
        include: [{
            model: models.Team,
            attributes: ['id', 'name'],
        }],
        order: [['generated_at', 'DESC']],
    });

    return flags.map(f => ({
        id: f.id,
        teamId: f.team_id,
        teamName: f.Team?.name || 'Global',
        flagValue: f.flag_value,
        generation: f.generation,
        generatedAt: f.generated_at,
        expiresAt: f.expires_at,
        isActive: f.is_active,
    }));
}

/**
 * Valide un token d'accès au flag
 */
async function validateFlagAccessToken(token, challengeId) {
    const accessToken = await models.FlagAccessToken.findOne({
        where: {
            token,
            challenge_id: challengeId,
            revoked: false,
        },
    });

    if (!accessToken) return null;
    if (new Date(accessToken.expires_at) < new Date()) return null;

    return {
        teamId: accessToken.team_id,
        siteId: accessToken.site_id,
    };
}

module.exports = {
    regenerateFlags,
    regenerateFlagForTeam,
    getOrCreateFlagAccessToken,
    listDynamicFlags,
    validateFlagAccessToken,
};