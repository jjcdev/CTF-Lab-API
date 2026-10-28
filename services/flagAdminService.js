const { createHash, randomBytes } = require('crypto');
const { Op } = require('sequelize');
const models = require('../models');
const logger = require('../lib/logger');
const { cacheDelPattern } = require('../lib/redis');
const { NotFoundError } = require('../lib/errors');
const notificationService = require('./notificationService');

async function listDynamicFlags(challengeId) {
    const flags = await models.DynamicFlag.findAll({
        where: { challenge_id: challengeId },
        include: [{ model: models.Team, attributes: ['id', 'name'] }],
        order: [['generated_at', 'DESC']]
    });
    return flags.map(f => ({
        id: f.id, teamId: f.team_id, teamName: f.Team?.name || 'Global',
        flagValue: f.flag_value, generation: f.generation,
        generatedAt: f.generated_at, expiresAt: f.expires_at, isActive: f.is_active
    }));
}

async function regenerateFlags({ challengeId, targetMode, teamIds, teamId, applyMode, adminUserId }) {
    const challenge = await models.Challenge.findByPk(challengeId);
    if (!challenge) throw new NotFoundError('Challenge');
    if (!challenge.flag_config_json || challenge.flag_config_json.type !== 'dynamic') {
        throw new Error('Ce challenge n\'a pas de flag dynamique');
    }

    let targets = [];
    if (targetMode === 'all') {
        const teams = await models.Team.findAll({ where: { dissolved_at: null } });
        targets = teams.map(t => t.id);
    } else if (targetMode === 'selected' && Array.isArray(teamIds)) {
        targets = teamIds;
    } else if (targetMode === 'single' && teamId) {
        targets = [teamId];
    }

    const results = [];
    for (const tid of targets) {
        try {
            // Désactiver les anciens flags
            await models.DynamicFlag.update({ is_active: false }, { where: { challenge_id: challengeId, team_id: tid, is_active: true } });
            
            // Générer un nouveau flag (simplifié pour l'exemple)
            const hash = createHash('sha256').update(`${tid}:${challengeId}:${Date.now()}`).digest('hex').substring(0, 8);
            const newFlagValue = challenge.flag_config_json.template.replace('%HASH8%', hash).replace('%TEAM_SHORT%', tid.replace('team-', ''));
            
            await models.DynamicFlag.create({
                challenge_id: challengeId, team_id: tid, flag_value: newFlagValue,
                generation: 1, expires_at: new Date(Date.now() + 3600000), is_active: true
            });
            results.push({ teamId: tid, flag: newFlagValue, success: true });
        } catch (err) {
            results.push({ teamId: tid, success: false, error: err.message });
        }
    }

    await models.AdminModification.create({
        admin_user_id: adminUserId, action_type: 'FLAG_REGENERATED',
        target_type: 'challenge', target_id: challengeId,
        details_json: { targetMode, teamsAffected: targets.length, applyMode }
    });

    await cacheDelPattern(`dflag:${challengeId}:*`);

    if (applyMode === 'restart_challenge') {
        for (const tid of targets) {
            const members = await models.TeamMember.findAll({ where: { team_id: tid } });
            for (const m of members) {
                await notificationService.create({
                    userId: m.user_id, type: 'CHALLENGE_RESET',
                    title: 'Challenge réinitialisé', message: `Le challenge "${challenge.title}" a été réinitialisé.`,
                    severity: 'warning', payload: { challengeId }
                });
            }
        }
    }

    return { challengeId, regeneratedCount: results.filter(r => r.success).length, results };
}

async function getOrCreateFlagAccessToken(teamId, challengeId, siteId = null) {
    const whereBase = {
        team_id: teamId,
        challenge_id: challengeId,
        revoked: false,
        used: false,
        expires_at: { [Op.gt]: new Date() },
    };
    if (siteId === null) {
        whereBase.site_id = { [Op.is]: null };
    } else {
        whereBase.site_id = siteId;
    }

    const existing = await models.FlagAccessToken.findOne({
        where: whereBase,
        order: [['created_at', 'DESC']],
    });

    if (existing) return existing.token;

    const revokeWhere = { team_id: teamId, challenge_id: challengeId, revoked: false };
    if (siteId === null) {
        revokeWhere.site_id = { [Op.is]: null };
    } else {
        revokeWhere.site_id = siteId;
    }
    await models.FlagAccessToken.update({ revoked: true }, { where: revokeWhere });

    const token = 'ftok_' + randomBytes(16).toString('hex');
    const expiresAt = new Date(Date.now() + 30000);

    const createData = {
        team_id: teamId,
        challenge_id: challengeId,
        token,
        expires_at: expiresAt,
    };
    if (siteId !== null) {
        createData.site_id = siteId;
    }

    await models.FlagAccessToken.create(createData);
    return token;
}
async function validateFlagAccessToken(token, challengeId) {
    const accessToken = await models.FlagAccessToken.findOne({
        where: { token, challenge_id: challengeId, revoked: false, used: false },
    });

    if (!accessToken) return null;
    if (new Date(accessToken.expires_at) < new Date()) return null;

    await accessToken.update({ used: true });

    return { teamId: accessToken.team_id, siteId: accessToken.site_id };
}
module.exports = { listDynamicFlags, regenerateFlags, getOrCreateFlagAccessToken,validateFlagAccessToken };
