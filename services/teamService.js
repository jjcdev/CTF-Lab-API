const { Op, fn, col } = require('sequelize');
const bcrypt = require('bcrypt');
const crypto = require('crypto');

const { Team, TeamMember, User, JoinRequest, Invitation, TeamActivity, Setting } = require('../models');
const logger = require('../lib/logger');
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
    ValidationError,
} = require('../lib/errors');

async function verifyCaptainPassword(user, password) {
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) throw new AuthInvalidCredentialsError();
    return true;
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
        metadata_json: metadata ? JSON.stringify(metadata) : null,
    });
}

async function onTeamDissolved(teamId) {
    await JoinRequest.update({ status: 'expired' }, { where: { team_id: teamId, status: 'pending' } });
    await Invitation.update({ status: 'expired' }, { where: { team_id: teamId, status: 'pending' } });
}

async function getTeamById(teamId) {
    const team = await Team.findByPk(teamId, {
        include: [
            { model: User, as: 'captain', attributes: ['id', 'username', 'email'] },
            { model: User, as: 'members', attributes: ['id', 'username', 'avatar_url'] },
        ],
    });
    if (!team) throw new NotFoundError('Équipe introuvable');
    return team;
}

async function validateJoinCode(teamId, code) {
    const team = await Team.findByPk(teamId, { attributes: ['id', 'join_code'] });
    if (!team) throw new NotFoundError('Équipe introuvable');
    if (!team.join_code) return true;
    if (!code) return false;

    const codeBuffer = Buffer.from(code);
    const storedBuffer = Buffer.from(team.join_code);
    if (codeBuffer.length !== storedBuffer.length) return false;
    return crypto.timingSafeEqual(codeBuffer, storedBuffer);
}

async function getCaptainPassword(teamId) {
    const team = await Team.findByPk(teamId, {
        attributes: ['captain_id'],
        include: [{ model: User, as: 'captain', attributes: ['id', 'password_hash'] }],
    });
    if (!team || !team.captain) throw new NotFoundError('Capitaine introuvable');
    return team.captain.password_hash;
}

async function isCaptain(userId, teamId) {
    const member = await TeamMember.findOne({ where: { user_id: userId, team_id: teamId, role: 'captain' } });
    return !!member;
}

async function getMaxMembers() {
    const setting = await Setting.findByPk('maxMembersPerTeam');
    return setting ? parseInt(setting.value, 10) : 4;
}

async function isTeamFull(teamId) {
    const [count, max] = await Promise.all([countTeamMembers(teamId), getMaxMembers()]);
    return count >= max;
}

async function listTeams() {
    const teams = await Team.findAll({
        where: { dissolved_at: null },
        include: [{ model: User, as: 'captain', attributes: ['id', 'username'] }],
        order: [['created_at', 'ASC']],
    });

    const counts = await TeamMember.findAll({
        attributes: ['team_id', [fn('COUNT', col('id')), 'count']],
        group: ['team_id'],
        raw: true,
    });
    const countMap = Object.fromEntries(counts.map(c => [c.team_id, Number(c.count)]));

    return {
        total: teams.length,
        page: 1,
        limit: teams.length,
        teams: teams.map(t => {
            const count = countMap[t.id] || 0;
            return {
                id: t.id,
                name: t.name,
                logoUrl: t.logo_url,
                captainName: t.captain?.username || null,
                membersCount: count,
                maxMembers: t.max_members,
                requiresJoinCode: !!t.join_code,
                acceptsJoinRequests: count < t.max_members,
                createdAt: t.created_at,
            };
        }),
    };
}

async function searchTeams(query) {
    const teams = await Team.findAll({
        where: { dissolved_at: null, name: { [Op.like]: `%${query}%` } },
        include: [{ model: User, as: 'captain', attributes: ['id', 'username'] }],
        limit: 20,
    });

    const counts = await TeamMember.findAll({
        attributes: ['team_id', [fn('COUNT', col('id')), 'count']],
        group: ['team_id'],
        raw: true,
    });
    const countMap = Object.fromEntries(counts.map(c => [c.team_id, Number(c.count)]));

    return {
        query,
        total: teams.length,
        page: 1,
        limit: 20,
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
                acceptsJoinRequests: count < t.max_members,
            };
        }),
    };
}

async function getTeamPublic(teamId) {
    const team = await Team.findOne({
        where: { id: teamId, dissolved_at: null },
        include: [
            { model: User, as: 'captain', attributes: ['id', 'username'] },
            {
                model: User,
                as: 'members',
                attributes: ['id', 'username', 'avatar_url'],
                through: { attributes: ['role'] },
            },
        ],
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
            role: u.TeamMember?.role || 'member',
        })),
        stats: { points: Number(stats.points), solvedCount: Number(stats.solved), rank: null },
    };
}

async function createTeam({ user, name, joinCode, logoFile, binomeNumber = null }) {
    const existing = await TeamMember.findOne({ where: { user_id: user.id } });
    if (existing) throw new AlreadyInTeamError();

    const nameTaken = await Team.findOne({ where: { name } });
    if (nameTaken) throw new TeamNameTakenError();

    if (binomeNumber !== null && binomeNumber !== undefined) {
        const binomeTaken = await Team.findOne({ where: { binome_number: binomeNumber } });
        if (binomeTaken) {
            throw new ValidationError([{ field: 'binomeNumber', message: `Binôme ${binomeNumber} déjà assigné à l'équipe ${binomeTaken.name}` }]);
        }
    }

    const setting = await Setting.findByPk('maxMembersPerTeam');
    const maxMembers = setting ? parseInt(setting.value, 10) : config.ctf.defaultMaxMembersPerTeam;

    const team = await getSequelize().transaction(async (tx) => {
        const newTeam = await Team.create({
            name,
            captain_id: user.id,
            join_code: joinCode || null,
            max_members: maxMembers,
            logo_url: logoFile ? `/uploads/logos/${logoFile.filename}` : null,
            binome_number: binomeNumber,
        }, { transaction: tx });

        await TeamMember.create({ team_id: newTeam.id, user_id: user.id, role: 'captain' }, { transaction: tx });
        await TeamActivity.create({
            team_id: newTeam.id, actor_id: user.id, type: 'TEAM_CREATED',
            message: `L'équipe ${name} a été créée.`,
        }, { transaction: tx });
        return newTeam;
    });

    logger.info(`Équipe créée: ${name} (${team.id}, binome=${binomeNumber}) par ${user.username}`);
    return {
        id: team.id,
        name: team.name,
        logoUrl: team.logo_url,
        captainId: team.captain_id,
        binomeNumber: team.binome_number,
        members: [{ id: user.id, username: user.username, role: 'captain' }],
    };
}

async function getMyTeam(userId) {
    const membership = await TeamMember.findOne({
        where: { user_id: userId },
        include: [{ model: Team, include: [{ model: User, as: 'captain', attributes: ['id', 'username'] }] }],
    });

    if (!membership || !membership.Team || membership.Team.dissolved_at) return null;

    const team = membership.Team;
    const isCaptain = membership.role === 'captain';

    const members = await TeamMember.findAll({
        where: { team_id: team.id },
        include: [{ model: User, attributes: ['id', 'username', 'avatar_url'] }],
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
            role: m.role,
        })),
    };

    if (isCaptain) response.joinCode = team.join_code;
    return response;
}

async function updateMyTeam({ user, name, joinCode, logoFile }) {
    const membership = await TeamMember.findOne({ where: { user_id: user.id } });
    if (!membership) throw new NotTeamMemberError();
    if (membership.role !== 'captain') throw new NotTeamCaptainError();

    const team = membership.Team || await Team.findByPk(membership.team_id);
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

async function dissolveTeamInternal(teamId, actorId = 'system') {
    const team = await Team.findByPk(teamId);
    if (!team || team.dissolved_at) return { dissolved: false };

    const members = await TeamMember.findAll({ where: { team_id: teamId }, attributes: ['user_id'] });
    const memberIds = members.map(m => m.user_id);

    await getSequelize().transaction(async (tx) => {
        await team.update({ dissolved_at: new Date() }, { transaction: tx });
        await TeamMember.destroy({ where: { team_id: teamId }, transaction: tx });
    });

    await onTeamDissolved(teamId);

    for (const uid of memberIds) {
        await notificationService.create({
            userId: uid,
            type: 'TEAM_DISSOLVED',
            title: 'Équipe dissoute',
            message: `L'équipe "${team.name}" a été dissoute.`,
            severity: 'warning',
            payload: { teamId },
        });
    }

    logger.info(`Équipe dissoute: ${team.name} (${teamId}) par ${actorId}`);
    return { dissolved: true, teamId };
}

async function leaveTeam({ user }) {
    const membership = await TeamMember.findOne({ where: { user_id: user.id } });
    if (!membership) throw new NotTeamMemberError();

    const teamId = membership.team_id;
    const isCaptain = membership.role === 'captain';

    if (isCaptain) {
        const count = await countTeamMembers(teamId);
        if (count > 1) throw new CaptainCannotLeaveError();

        await dissolveTeamInternal(teamId, user.id);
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
            payload: { teamId, userId: user.id },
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
            team_id: teamId, actor_id: user.id, type: 'CAPTAIN_TRANSFERRED',
            message: `Le rôle de capitaine a été transféré.`,
            metadata_json: JSON.stringify({ newCaptainUserId }),
        }, { transaction: tx });
    });

    await notificationService.create({
        userId: newCaptainUserId,
        type: 'CAPTAIN_TRANSFERRED',
        title: 'Vous êtes capitaine',
        message: `Vous êtes désormais capitaine de l'équipe.`,
        severity: 'success',
        payload: { teamId },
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
            team_id: membership.team_id, actor_id: user.id, type: 'MEMBER_KICKED',
            message: `${targetUser?.username || 'Un membre'} a été exclu de l'équipe.`,
            metadata_json: JSON.stringify({ targetUserId }),
        }, { transaction: tx });
    });

    await notificationService.create({
        userId: targetUserId,
        type: 'MEMBER_KICKED',
        title: 'Exclu de l\'équipe',
        message: `Vous avez été exclu de l'équipe.`,
        severity: 'warning',
        payload: { teamId: membership.team_id },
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

    return await dissolveTeamInternal(team.id, user.id);
}

async function getTeamActivity(userId, limit = 50) {
    const membership = await TeamMember.findOne({ where: { user_id: userId } });
    if (!membership) throw new NotTeamMemberError();

    const activities = await TeamActivity.findAll({
        where: { team_id: membership.team_id },
        include: [{ model: User, as: 'actor', attributes: ['id', 'username'] }],
        order: [['created_at', 'DESC']],
        limit,
    });

    return activities.map(a => ({
        id: a.id,
        type: a.type,
        actorUsername: a.actor?.username,
        message: a.message,
        metadata: a.metadata_json ? (typeof a.metadata_json === 'string' ? JSON.parse(a.metadata_json) : a.metadata_json) : null,
        timestamp: a.created_at,
    }));
}

module.exports = {
    getTeamById,
    validateJoinCode,
    getCaptainPassword,
    isCaptain,
    getMaxMembers,
    isTeamFull,
    countTeamMembers,
    verifyCaptainPassword,
    logActivity,
    onTeamDissolved,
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
    dissolveTeamInternal,
    getTeamActivity,
    ValidationError
};