const { Op } = require('sequelize');
const bcrypt = require('bcrypt');

const { Team, TeamMember, User, TeamActivity, Submission, Setting } = require('../models');
const logger = require('../lib/logger');
const { generateId, PREFIXES } = require('../lib/ids');
const membershipService = require('./membershipService');
const notificationService = require('./notificationService');
const { getSequelize } = require('../config/database');
const config = require('../config');

const {
    AlreadyInTeamError,
    TeamNameTakenError,
    NotTeamMemberError,
    NotTeamCaptainError,
    CaptainCannotLeaveError,
    AuthInvalidCredentialsError,
    NotFoundError,
    TeamFullError
} = require('../lib/errors');

async function verifyCaptainPassword(user, password) {
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) throw new AuthInvalidCredentialsError();
    return true;
}

async function getMembershipWithTeam(userId) {
    return TeamMember.findOne({
        where: { user_id: userId },
        include: [{
            model: Team,
            include: [{ model: User, as: 'captain', attributes: ['id', 'username'] }]
        }]
    });
}

async function countTeamMembers(teamId) {
    return TeamMember.count({ where: { team_id: teamId } });
}

async function logActivity(teamId, actorId, type, message, metadata = null) {
    await TeamActivity.create({
        team_id: teamId,
        actor_id: actorId,
        type,
        message,
        metadata_json: metadata
    });
}

// ============================================
// LISTES & RECHERCHE
// ============================================

async function listTeams() {
    const teams = await Team.findAll({
        where: { dissolved_at: null },
        include: [{ model: User, as: 'captain', attributes: ['id', 'username'] }],
        order: [['created_at', 'ASC']]
    });

    const counts = await TeamMember.findAll({
        attributes: ['team_id', [getSequelize().fn('COUNT', getSequelize().col('id')), 'count']],
        group: ['team_id'],
        raw: true
    });
    const countMap = Object.fromEntries(counts.map(c => [c.team_id, Number(c.count)]));

    return teams.map(t => ({
        id: t.id,
        name: t.name,
        logoUrl: t.logo_url,
        captainName: t.captain?.username || null,
        membersCount: countMap[t.id] || 0,
        maxMembers: t.max_members,
        createdAt: t.created_at
    }));
}

async function searchTeams(query) {
    const teams = await Team.findAll({
        where: {
            dissolved_at: null,
            name: { [Op.like]: `%${query}%` }
        },
        include: [{ model: User, as: 'captain', attributes: ['id', 'username'] }],
        limit: 20
    });

    const counts = await TeamMember.findAll({
        attributes: ['team_id', [getSequelize().fn('COUNT', getSequelize().col('id')), 'count']],
        group: ['team_id'],
        raw: true
    });
    const countMap = Object.fromEntries(counts.map(c => [c.team_id, Number(c.count)]));

    return {
        query,
        results: teams.map(t => {
            const count = countMap[t.id] || 0;
            return {
                id: t.id,
                name: t.name,
                logoUrl: t.logo_url,
                captainName: t.captain?.username || null,
                membersCount: count,
                maxMembers: t.max_members,
                requiresJoinCode: !!t.join_code,
                acceptsJoinRequests: count < t.max_members
            };
        })
    };
}

async function getTeamPublic(teamId) {
    const team = await Team.findOne({
        where: { id: teamId, dissolved_at: null },
        include: [
            { model: User, as: 'captain', attributes: ['id', 'username'] },
            { model: User, as: 'members', attributes: ['id', 'username', 'avatar_url'], through: { attributes: ['role'] } }
        ]
    });

    if (!team) throw new NotFoundError('Équipe');

    const [statsRows] = await getSequelize().query(`
        SELECT COALESCE(SUM(points_earned), 0) AS points, COUNT(DISTINCT CASE WHEN is_correct = 1 THEN challenge_id END) AS solved
        FROM submissions WHERE team_id = :teamId AND is_correct = 1
    `, { replacements: { teamId } });

    const stats = statsRows[0] || { points: 0, solved: 0 };

    return {
        id: team.id,
        name: team.name,
        logoUrl: team.logo_url,
        captainId: team.captain_id,
        captainName: team.captain?.username || null,
        members: (team.members || []).map(u => ({
            id: u.id,
            username: u.username,
            avatarUrl: u.avatar_url,
            role: u.team_members?.role || u.TeamMember?.role || 'member'
        })),
        stats: {
            points: Number(stats.points),
            solvedCount: Number(stats.solved),
            rank: null 
        }
    };
}

// ============================================
// CRÉATION & MODIFICATION
// ============================================

async function createTeam({ user, name, joinCode, logoFile }) {
    const existing = await TeamMember.findOne({ where: { user_id: user.id } });
    if (existing) throw new AlreadyInTeamError();

    const nameTaken = await Team.findOne({ where: { name } });
    if (nameTaken) throw new TeamNameTakenError();

    const setting = await Setting.findByPk('maxMembersPerTeam');
    const maxMembers = setting ? parseInt(setting.value, 10) : config.ctf.defaultMaxMembersPerTeam;

    const team = await getSequelize().transaction(async (tx) => {
        const newTeam = await Team.create({
            name,
            captain_id: user.id,
            join_code: joinCode || null,
            max_members: maxMembers,
            logo_url: logoFile ? `/uploads/logos/${logoFile.filename}` : null
        }, { transaction: tx });

        await TeamMember.create({
            team_id: newTeam.id,
            user_id: user.id,
            role: 'captain'
        }, { transaction: tx });

        await TeamActivity.create({
            team_id: newTeam.id,
            actor_id: user.id,
            type: 'TEAM_CREATED',
            message: `L'équipe ${name} a été créée.`
        }, { transaction: tx });

        return newTeam;
    });

    logger.info(`Équipe créée: ${name} (${team.id}) par ${user.username}`);

    return {
        id: team.id,
        name: team.name,
        logoUrl: team.logo_url,
        captainId: team.captain_id,
        members: [{ id: user.id, username: user.username, role: 'captain' }]
    };
}

async function getMyTeam(userId) {
    const membership = await getMembershipWithTeam(userId);
    if (!membership || !membership.Team || membership.Team.dissolved_at) return null;

    const team = membership.Team;
    const isCaptain = membership.role === 'captain';

    const members = await TeamMember.findAll({
        where: { team_id: team.id },
        include: [{ model: User, attributes: ['id', 'username', 'avatar_url'] }]
    });

    const response = {
        id: team.id,
        name: team.name,
        logoUrl: team.logo_url,
        captainId: team.captain_id,
        maxMembers: team.max_members,
        color: team.color,
        createdAt: team.created_at,
        members: members.map(m => ({
            id: m.User.id,
            username: m.User.username,
            avatarUrl: m.User.avatar_url,
            role: m.role
        }))
    };

    if (isCaptain) {
        response.joinCode = team.join_code;
    }

    return response;
}

async function updateMyTeam({ user, name, joinCode, logoFile }) {
    const membership = await getMembershipWithTeam(user.id);
    if (!membership) throw new NotTeamMemberError();
    if (membership.role !== 'captain') throw new NotTeamCaptainError();

    const team = membership.Team;
    const updates = {};

    if (name && name !== team.name) {
        const taken = await Team.findOne({ where: { name, id: { [Op.ne]: team.id } } });
        if (taken) throw new TeamNameTakenError();
        updates.name = name;
    }

    if (joinCode !== undefined) updates.join_code = joinCode || null;
    if (logoFile) updates.logo_url = `/uploads/logos/${logoFile.filename}`;

    await team.update(updates);
    await logActivity(team.id, user.id, 'TEAM_UPDATED', `Les informations de l'équipe ont été mises à jour.`);

    return { id: team.id, name: team.name, logoUrl: team.logo_url };
}

// ============================================
// GESTION DES MEMBRES
// ============================================

async function leaveTeam({ user }) {
    const membership = await TeamMember.findOne({ where: { user_id: user.id } });
    if (!membership) throw new NotTeamMemberError();

    const teamId = membership.team_id;
    const isCaptain = membership.role === 'captain';

    if (isCaptain) {
        const count = await countTeamMembers(teamId);
        if (count > 1) throw new CaptainCannotLeaveError();

        await getSequelize().transaction(async (tx) => {
            await membership.destroy({ transaction: tx });
            await Team.update({ dissolved_at: new Date() }, { where: { id: teamId }, transaction: tx });
        });

        await membershipService.onTeamDissolved(teamId);
        logger.info(`Équipe dissoute (capitaine seul parti): ${teamId}`);
        return { dissolved: true };
    }

    await membership.destroy();
    await logActivity(teamId, user.id, 'MEMBER_LEFT', `${user.username} a quitté l'équipe.`);

    const team = await Team.findByPk(teamId);
    if (team) {
        await notificationService.create({
            userId: team.captain_id,
            type: 'MEMBER_LEFT',
            title: 'Membre parti',
            message: `${user.username} a quitté l'équipe.`,
            severity: 'info',
            payload: { teamId, userId: user.id }
        });
    }

    return { dissolved: false };
}

async function transferCaptain({ user, newCaptainUserId, captainConfirmPassword }) {
    await verifyCaptainPassword(user, captainConfirmPassword);

    const membership = await TeamMember.findOne({ where: { user_id: user.id } });
    if (!membership) throw new NotTeamMemberError();
    if (membership.role !== 'captain') throw new NotTeamCaptainError();

    const teamId = membership.team_id;
    const target = await TeamMember.findOne({ where: { team_id: teamId, user_id: newCaptainUserId } });
    if (!target) throw new NotFoundError('Membre de l\'équipe');
    if (target.user_id === user.id) throw new AuthInvalidCredentialsError();

    await getSequelize().transaction(async (tx) => {
        await membership.update({ role: 'member' }, { transaction: tx });
        await target.update({ role: 'captain' }, { transaction: tx });
        await Team.update({ captain_id: newCaptainUserId }, { where: { id: teamId }, transaction: tx });
        await TeamActivity.create({
            team_id: teamId,
            actor_id: user.id,
            type: 'CAPTAIN_TRANSFERRED',
            message: `Le rôle de capitaine a été transféré.`,
            metadata_json: { newCaptainUserId }
        }, { transaction: tx });
    });

    await notificationService.create({
        userId: newCaptainUserId,
        type: 'CAPTAIN_TRANSFERRED',
        title: 'Vous êtes capitaine',
        message: `Vous êtes désormais capitaine de l'équipe.`,
        severity: 'success',
        payload: { teamId }
    });

    logger.security(`Transfert de capitaine: ${user.id} → ${newCaptainUserId} (équipe ${teamId})`);
    return { newCaptainUserId };
}

async function kickMember({ user, targetUserId, captainConfirmPassword }) {
    await verifyCaptainPassword(user, captainConfirmPassword);

    const membership = await TeamMember.findOne({ where: { user_id: user.id } });
    if (!membership) throw new NotTeamMemberError();
    if (membership.role !== 'captain') throw new NotTeamCaptainError();
    if (targetUserId === user.id) throw new CaptainCannotLeaveError();

    const target = await TeamMember.findOne({ where: { team_id: membership.team_id, user_id: targetUserId } });
    if (!target) throw new NotFoundError('Membre de l\'équipe');

    const targetUser = await User.findByPk(targetUserId);

    await getSequelize().transaction(async (tx) => {
        await target.destroy({ transaction: tx });
        await TeamActivity.create({
            team_id: membership.team_id,
            actor_id: user.id,
            type: 'MEMBER_KICKED',
            message: `${targetUser?.username || 'Un membre'} a été exclu de l'équipe.`,
            metadata_json: { targetUserId }
        }, { transaction: tx });
    });

    await notificationService.create({
        userId: targetUserId,
        type: 'MEMBER_KICKED',
        title: 'Exclu de l\'équipe',
        message: `Vous avez été exclu de l'équipe.`,
        severity: 'warning',
        payload: { teamId: membership.team_id }
    });

    logger.security(`Membre exclu: ${targetUserId} de l'équipe ${membership.team_id} par ${user.id}`);
    return { targetUserId };
}

async function dissolveTeam({ user, captainConfirmPassword, confirmTeamName }) {
    await verifyCaptainPassword(user, captainConfirmPassword);

    const membership = await TeamMember.findOne({ where: { user_id: user.id } });
    if (!membership) throw new NotTeamMemberError();
    if (membership.role !== 'captain') throw new NotTeamCaptainError();

    const team = membership.Team || await Team.findByPk(membership.team_id);
    if (team.name !== confirmTeamName) throw new AuthInvalidCredentialsError();

    const memberIds = (await TeamMember.findAll({ where: { team_id: team.id }, attributes: ['user_id'], raw: true })).map(m => m.user_id);

    await getSequelize().transaction(async (tx) => {
        await team.update({ dissolved_at: new Date() }, { transaction: tx });
        await TeamMember.destroy({ where: { team_id: team.id }, transaction: tx });
    });

    await membershipService.onTeamDissolved(team.id);

    for (const uid of memberIds) {
        await notificationService.create({
            userId: uid,
            type: 'TEAM_DISSOLVED',
            title: 'Équipe dissoute',
            message: `L'équipe ${team.name} a été dissoute.`,
            severity: 'warning',
            payload: { teamId: team.id }
        });
    }

    logger.security(`Équipe dissoute: ${team.name} (${team.id}) par ${user.id}`);
    return { teamId: team.id };
}

async function getTeamActivity(userId, limit = 50) {
    const membership = await TeamMember.findOne({ where: { user_id: userId } });
    if (!membership) throw new NotTeamMemberError();

    const activities = await TeamActivity.findAll({
        where: { team_id: membership.team_id },
        include: [{ model: User, as: 'actor', attributes: ['id', 'username'] }],
        order: [['created_at', 'DESC']],
        limit
    });

    return activities.map(a => ({
        id: a.id,
        type: a.type,
        actorUsername: a.actor?.username,
        message: a.message,
        metadata: a.metadata_json,
        timestamp: a.created_at
    }));
}

module.exports = {
    listTeams,
    searchTeams,
    getTeamPublic,
    createTeam,
    getMyTeam,
    updateMyTeam,
    leaveTeam,
    transferCaptain,
    kickMember,
    dissolveTeam,
    getTeamActivity,
    verifyCaptainPassword,
    logActivity
};