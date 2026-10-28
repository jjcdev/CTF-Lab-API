const { Op, fn, col } = require('sequelize');

const models = require('../models');
const logger = require('../lib/logger');
const notificationService = require('./notificationService');
const membershipService = require('./membershipService');

const { NotFoundError, TeamFullError } = require('../lib/errors');

async function listTeams({ search, page = 1, limit = 50 }) {
    const where = {};
    if (search) where.name = { [Op.like]: `%${search}%` };

    const { count, rows } = await models.Team.findAndCountAll({
        where,
        include: [{ model: models.User, as: 'captain', attributes: ['id', 'username'] }],
        order: [['binome_number', 'ASC'], ['dissolved_at', 'ASC'], ['created_at', 'DESC']],
        limit,
        offset: (page - 1) * limit,
        distinct: true,
    });

    const teamIds = rows.map(t => t.id);
    let memberCounts = [];
    if (teamIds.length > 0) {
        memberCounts = await models.TeamMember.findAll({
            attributes: ['team_id', [fn('COUNT', col('id')), 'count']],
            where: { team_id: { [Op.in]: teamIds } },
            group: ['team_id'],
            raw: true,
        });
    }

    const countMap = Object.fromEntries(memberCounts.map(c => [c.team_id, Number(c.count)]));

    return {
        total: count,
        page,
        limit,
        teams: rows.map(t => ({
            id: t.id,
            name: t.name,
            captainId: t.captain_id,
            captainName: t.captain?.username || 'Inconnu',
            membersCount: countMap[t.id] || 0,
            maxMembers: t.max_members,
            binomeNumber: t.binome_number,
            dissolvedAt: t.dissolved_at,
            createdAt: t.created_at,
        })),
    };
}

async function deleteTeam(teamId, adminUserId) {
    const team = await models.Team.findByPk(teamId);
    if (!team) throw new NotFoundError('Équipe');

    const members = await models.TeamMember.findAll({ where: { team_id: teamId }, attributes: ['user_id'] });
    const memberIds = members.map(m => m.user_id);

    await models.sequelize.transaction(async (tx) => {
        await team.update({ dissolved_at: new Date() }, { transaction: tx });
        await models.TeamMember.destroy({ where: { team_id: teamId }, transaction: tx });
    });

    await membershipService.onTeamDissolved(teamId);

    for (const uid of memberIds) {
        await notificationService.create({
            userId: uid,
            type: 'TEAM_DISSOLVED',
            title: 'Équipe dissoute par un administrateur',
            message: `L'équipe "${team.name}" a été dissoute par un administrateur.`,
            severity: 'warning',
            payload: { teamId },
        });
    }

    logger.security(`Équipe supprimée par admin: ${team.name} (${teamId})`, { teamId, adminUserId });
    return { success: true, teamId };
}

async function forceAddMember(teamId, userId, adminUserId) {
    const team = await models.Team.findByPk(teamId);
    if (!team) throw new NotFoundError('Équipe');

    const user = await models.User.findByPk(userId);
    if (!user) throw new NotFoundError('Utilisateur');

    if (team.dissolved_at) throw new Error('Impossible d\'ajouter un membre à une équipe dissoute.');

    await models.sequelize.transaction(async (tx) => {
        const existing = await models.TeamMember.findOne({ where: { user_id: userId }, transaction: tx });
        if (existing) await models.TeamMember.destroy({ where: { user_id: userId }, transaction: tx });

        const currentCount = await models.TeamMember.count({ where: { team_id: teamId }, transaction: tx });
        if (currentCount >= team.max_members) throw new TeamFullError();

        await models.TeamMember.create({ team_id: teamId, user_id: userId, role: 'member' }, { transaction: tx });
        await models.TeamActivity.create({
            team_id: teamId, actor_id: adminUserId, type: 'MEMBER_JOINED',
            message: `${user.username} a été ajouté de force par un administrateur.`,
        }, { transaction: tx });
    });

    await notificationService.create({
        userId,
        type: 'TEAM_JOINED_ADMIN',
        title: 'Ajouté à une équipe par un administrateur',
        message: `Vous avez été ajouté à l'équipe "${team.name}" par un administrateur.`,
        severity: 'info',
        payload: { teamId },
    });

    logger.security(`Membre ajouté de force: ${user.username} → ${team.name}`, { teamId, userId, adminUserId });
    return { success: true, teamId, userId };
}
async function getTeamByBinome(binomeNumber) {
    if (binomeNumber === null || binomeNumber === undefined) {
        throw new NotFoundError('binome_number');
    }
    const team = await models.Team.findOne({
        where: { binome_number: binomeNumber, dissolved_at: null },
    });
    if (!team) throw new NotFoundError(`Binôme ${binomeNumber}`);
    return team;
}

module.exports = { listTeams, deleteTeam, forceAddMember,getTeamByBinome };