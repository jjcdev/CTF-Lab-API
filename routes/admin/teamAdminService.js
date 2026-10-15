const { Op } = require('sequelize');

const models = require('../models');
const logger = require('../lib/logger');
const notificationService = require('./notificationService');
const membershipService = require('./membershipService');
const { NotFoundError, TeamFullError } = require('../lib/errors');

/**
 * Liste toutes les équipes
 */
async function listTeams({ search, page = 1, limit = 50 }) {
    const where = {};
    if (search) {
        where.name = { [Op.like]: `%${search}%` };
    }

    const { count, rows } = await models.Team.findAndCountAll({
        where,
        include: [
            { model: models.User, as: 'captain', attributes: ['id', 'username'] },
        ],
        order: [['created_at', 'DESC']],
        limit,
        offset: (page - 1) * limit,
    });

    // Compter les membres
    const teamIds = rows.map(t => t.id);
    const memberCounts = await models.TeamMember.findAll({
        where: { team_id: { [Op.in]: teamIds } },
        attributes: ['team_id', [models.sequelize.fn('COUNT', models.sequelize.col('id')), 'count']],
        group: ['team_id'],
        raw: true,
    });
    const countMap = Object.fromEntries(memberCounts.map(c => [c.team_id, Number(c.count)]));

    return {
        total: count,
        page,
        limit,
        teams: rows.map(t => ({
            id: t.id,
            name: t.name,
            captainName: t.captain?.username,
            membersCount: countMap[t.id] || 0,
            maxMembers: t.max_members,
            dissolvedAt: t.dissolved_at,
            createdAt: t.created_at,
        })),
    };
}

/**
 * Supprime une équipe (admin)
 */
async function deleteTeam(teamId, adminUserId) {
    const team = await models.Team.findByPk(teamId);
    if (!team) throw new NotFoundError('Équipe');

    const memberIds = (await models.TeamMember.findAll({
        where: { team_id: teamId },
        attributes: ['user_id'],
        raw: true,
    })).map(m => m.user_id);

    await models.sequelize.transaction(async (tx) => {
        await team.update({ dissolved_at: new Date() }, { transaction: tx });
        await models.TeamMember.destroy({
            where: { team_id: teamId },
            transaction: tx,
        });
    });

    // Expirer les demandes/invitations
    await membershipService.onTeamDissolved(teamId);

    // Notifications
    for (const uid of memberIds) {
        await notificationService.create({
            userId: uid,
            type: 'TEAM_DISSOLVED',
            title: 'Équipe dissoute par admin',
            message: `L'équipe ${team.name} a été dissoute par un administrateur.`,
            severity: 'warning',
            payload: { teamId },
        });
    }

    logger.security(`Équipe supprimée par admin: ${team.name}`, { teamId, adminUserId });

    return { success: true };
}

/**
 * Ajoute de force un membre à une équipe
 */
async function forceAddMember(teamId, userId, adminUserId) {
    const team = await models.Team.findByPk(teamId);
    if (!team) throw new NotFoundError('Équipe');

    const user = await models.User.findByPk(userId);
    if (!user) throw new NotFoundError('Utilisateur');

    // Vérifier que l'utilisateur n'est pas déjà dans une équipe
    const existing = await models.TeamMember.findOne({ where: { user_id: userId } });
    if (existing) {
        // Retirer de l'ancienne équipe
        await models.TeamMember.destroy({ where: { user_id: userId } });
    }

    // Vérifier max members
    const memberCount = await models.TeamMember.count({ where: { team_id: teamId } });
    if (memberCount >= team.max_members) {
        throw new TeamFullError();
    }

    await models.TeamMember.create({
        team_id: teamId,
        user_id: userId,
        role: 'member',
    });

    await models.TeamActivity.create({
        team_id: teamId,
        actor_id: adminUserId,
        type: 'MEMBER_JOINED',
        message: `${user.username} a été ajouté par un administrateur.`,
    });

    await notificationService.create({
        userId,
        type: 'TEAM_JOINED_ADMIN',
        title: 'Ajouté à une équipe',
        message: `Vous avez été ajouté à l'équipe ${team.name} par un administrateur.`,
        severity: 'info',
        payload: { teamId },
    });

    logger.security(`Force member: ${user.username} → ${team.name}`, { teamId, userId, adminUserId });

    return { success: true };
}

module.exports = {
    listTeams,
    deleteTeam,
    forceAddMember,
};