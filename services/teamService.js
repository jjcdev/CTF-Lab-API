const bcrypt = require('bcrypt');
const { Op } = require('sequelize');

const models = require('../models');
const config = require('../config');
const logger = require('../lib/logger');
const notificationService = require('./notificationService');
const membershipService = require('./membershipService');

const {
    TeamNameTakenError,
    AlreadyInTeamError,
    CaptainCannotLeaveError,
    NotTeamMemberError,
    NotTeamCaptainError,
    AuthInvalidCredentialsError,
    TeamFullError,
    NotFoundError,
} = require('../lib/errors');

// ============================================
// UTILITAIRES
// ============================================

/**
 * Vérifie le mot de passe de confirmation du capitaine
 */
async function verifyCaptainPassword(user, password) {
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) throw new AuthInvalidCredentialsError();
    return true;
}

/**
 * Récupère la membership de l'utilisateur avec son équipe
 */
async function getMembershipWithTeam(userId) {
    const membership = await models.TeamMember.findOne({
        where: { user_id: userId },
        include: [{
            model: models.Team,
            include: [{ model: models.User, as: 'captain', attributes: ['id', 'username'] }],
        }],
    });
    return membership;
}

/**
 * Compte les membres actifs d'une équipe
 */
async function countMembers(teamId) {
    return models.TeamMember.count({ where: { team_id: teamId } });
}

/**
 * Journalise une activité d'équipe
 */
async function logActivity(teamId, actorId, type, message, metadata = null) {
    await models.TeamActivity.create({
        team_id: teamId,
        actor_id: actorId,
        type,
        message,
        metadata_json: metadata,
    });
}

// ============================================
// LISTES PUBLIQUES
// ============================================

/**
 * GET /teams — liste publique (AUCUN joinCode)
 */
async function listTeams() {
    const teams = await models.Team.findAll({
        where: { dissolved_at: null },
        include: [
            { model: models.User, as: 'captain', attributes: ['id', 'username'] },
        ],
        order: [['created_at', 'ASC']],
    });

    const counts = await models.TeamMember.findAll({
        attributes: ['team_id', [models.sequelize.fn('COUNT', models.sequelize.col('id')), 'count']],
        group: ['team_id'],
        raw: true,
    });
    const countMap = Object.fromEntries(counts.map(c => [c.team_id, Number(c.count)]));

    return teams.map(t => ({
        id: t.id,
        name: t.name,
        logoUrl: t.logo_url,
        captainName: t.captain?.username || null,
        membersCount: countMap[t.id] || 0,
        maxMembers: t.max_members,
        createdAt: t.created_at,
    }));
}

/**
 * GET /teams/search?q= — recherche publique
 */
async function searchTeams(query) {
    const teams = await models.Team.findAll({
        where: {
            dissolved_at: null,
            name: { [Op.like]: `%${query}%` },
        },
        include: [{ model: models.User, as: 'captain', attributes: ['id', 'username'] }],
        limit: 20,
    });

    const counts = await models.TeamMember.findAll({
        attributes: ['team_id', [models.sequelize.fn('COUNT', models.sequelize.col('id')), 'count']],
        group: ['team_id'],
        raw: true,
    });
    const countMap = Object.fromEntries(counts.map(c => [c.team_id, Number(c.count)]));

    return {
        query,
        results: teams.map(t => ({
            id: t.id,
            name: t.name,
            logoUrl: t.logo_url,
            captainName: t.captain?.username || null,
            membersCount: countMap[t.id] || 0,
            maxMembers: t.max_members,
            requiresJoinCode: !!t.join_code,
            acceptsJoinRequests: countMap[t.id] < t.max_members,
        })),
    };
}

/**
 * GET /teams/:id — détail public
 * 🔒 JAMAIS de joinCode, JAMAIS d'emails
 */
async function getTeamPublic(teamId) {
    const team = await models.Team.findOne({
        where: { id: teamId, dissolved_at: null },
        include: [
            { model: models.User, as: 'captain', attributes: ['id', 'username'] },
            {
                model: models.User,
                as: 'members',
                attributes: ['id', 'username', 'avatar_url'],
                through: { attributes: ['role'] },
            },
        ],
    });

    if (!team) throw new NotFoundError('Équipe');

    // Statistiques de l'équipe
    const sequelize = require('../config/database').getSequelize();
    const [statsRows] = await sequelize.query(`
        SELECT
            COALESCE(SUM(points_earned), 0) AS points,
            COUNT(DISTINCT CASE WHEN is_correct = 1 THEN challenge_id END) AS solved
        FROM submissions
        WHERE team_id = :teamId AND is_correct = 1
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
            role: u.team_members?.role || u.TeamMember?.role || 'member',
        })),
        stats: {
            points: Number(stats.points),
            solvedCount: Number(stats.solved),
            rank: null, // complété par la route si besoin
        },
    };
}

// ============================================
// CRÉATION
// ============================================

/**
 * POST /teams (multipart) — création + capitaine automatique
 */
async function createTeam({ user, name, joinCode, logoFile }) {
    // 1. Déjà dans une équipe ?
    const existing = await models.TeamMember.findOne({ where: { user_id: user.id } });
    if (existing) throw new AlreadyInTeamError();

    // 2. Nom unique ?
    const nameTaken = await models.Team.findOne({ where: { name } });
    if (nameTaken) throw new TeamNameTakenError();

    const setting = await models.Setting.findByPk('max_members_per_team');
    const maxMembers = setting ? parseInt(setting.value, 10) : config.ctf.defaultMaxMembersPerTeam;

    // 3. Création en transaction
    const team = await models.sequelize.transaction(async (tx) => {
        const newTeam = await models.Team.create({
            name,
            captain_id: user.id,
            join_code: joinCode || null,
            max_members: maxMembers,
            logo_url: logoFile ? `/uploads/logos/${logoFile.filename}` : null,
        }, { transaction: tx });

        await models.TeamMember.create({
            team_id: newTeam.id,
            user_id: user.id,
            role: 'captain',
        }, { transaction: tx });

        await models.TeamActivity.create({
            team_id: newTeam.id,
            actor_id: user.id,
            type: 'TEAM_CREATED',
            message: `L'équipe ${name} a été créée.`,
        }, { transaction: tx });

        return newTeam;
    });

    logger.info(`Équipe créée: ${name} (${team.id}) par ${user.username}`);

    return {
        id: team.id,
        name: team.name,
        logoUrl: team.logo_url,
        captainId: team.captain_id,
        members: [{ id: user.id, username: user.username, role: 'captain' }],
    };
}

// ============================================
// CONSULTATION PERSONNELLE
// ============================================

/**
 * GET /teams/me — masquage conditionnel du joinCode
 */
async function getMyTeam(userId) {
    const membership = await getMembershipWithTeam(userId);
    if (!membership || !membership.Team || membership.Team.dissolved_at) return null;

    const team = membership.Team;
    const isCaptain = membership.role === 'captain';

    const members = await models.TeamMember.findAll({
        where: { team_id: team.id },
        include: [{ model: models.User, attributes: ['id', 'username', 'avatar_url'] }],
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

    // 🔒 joinCode visible UNIQUEMENT pour le capitaine
    if (isCaptain) {
        response.joinCode = team.join_code;
    }

    return response;
}

// ============================================
// MODIFICATION (capitaine)
// ============================================

/**
 * PUT /teams/me (multipart)
 */
async function updateMyTeam({ user, name, joinCode, logoFile }) {
    const membership = await getMembershipWithTeam(user.id);
    if (!membership) throw new NotTeamMemberError();
    if (membership.role !== 'captain') throw new NotTeamCaptainError();

    const team = membership.Team;
    const updates = {};

    if (name && name !== team.name) {
        const taken = await models.Team.findOne({
            where: { name, id: { [Op.ne]: team.id } },
        });
        if (taken) throw new TeamNameTakenError();
        updates.name = name;
    }

    if (joinCode !== undefined) updates.join_code = joinCode || null;
    if (logoFile) updates.logo_url = `/uploads/logos/${logoFile.filename}`;

    await team.update(updates);

    await logActivity(team.id, user.id, 'TEAM_UPDATED', `Les informations de l'équipe ont été mises à jour.`);

    return {
        id: team.id,
        name: team.name,
        logoUrl: team.logo_url,
    };
}

// ============================================
// QUITTER
// ============================================

/**
 * POST /teams/leave
 * Règle : un capitaine avec d'autres membres ne peut pas partir
 */
async function leaveTeam({ user }) {
    const membership = await models.TeamMember.findOne({ where: { user_id: user.id } });
    if (!membership) throw new NotTeamMemberError();

    const teamId = membership.team_id;
    const isCaptain = membership.role === 'captain';

    if (isCaptain) {
        const count = await countMembers(teamId);
        if (count > 1) throw new CaptainCannotLeaveError();

        // Capitaine seul → dissolution implicite de l'équipe vide
        await models.sequelize.transaction(async (tx) => {
            await membership.destroy({ transaction: tx });
            await models.Team.update(
                { dissolved_at: new Date() },
                { where: { id: teamId }, transaction: tx }
            );
        });

        // ✅ Notifie le membershipService de la dissolution
        await membershipService.onTeamDissolved(teamId);

        logger.info(`Équipe dissoute (capitaine seul parti): ${teamId}`);
        return { dissolved: true };
    }

    await membership.destroy();
    await logActivity(teamId, user.id, 'MEMBER_LEFT', `${user.username} a quitté l'équipe.`);

    // Notification du capitaine
    const team = await models.Team.findByPk(teamId);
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

// ============================================
// TRANSFERT DE CAPITAINAT
// ============================================

async function transferCaptain({ user, newCaptainUserId, captainConfirmPassword }) {
    await verifyCaptainPassword(user, captainConfirmPassword);

    const membership = await models.TeamMember.findOne({ where: { user_id: user.id } });
    if (!membership) throw new NotTeamMemberError();
    if (membership.role !== 'captain') throw new NotTeamCaptainError();

    const teamId = membership.team_id;

    const target = await models.TeamMember.findOne({
        where: { team_id: teamId, user_id: newCaptainUserId },
    });
    if (!target) throw new NotFoundError('Membre de l\'équipe');
    if (target.user_id === user.id) throw new AuthInvalidCredentialsError();

    await models.sequelize.transaction(async (tx) => {
        await membership.update({ role: 'member' }, { transaction: tx });
        await target.update({ role: 'captain' }, { transaction: tx });
        await models.Team.update(
            { captain_id: newCaptainUserId },
            { where: { id: teamId }, transaction: tx }
        );
        await models.TeamActivity.create({
            team_id: teamId,
            actor_id: user.id,
            type: 'CAPTAIN_TRANSFERRED',
            message: `Le rôle de capitaine a été transféré.`,
            metadata_json: { newCaptainUserId },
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

// ============================================
// EXCLUSION D'UN MEMBRE
// ============================================

async function kickMember({ user, targetUserId, captainConfirmPassword }) {
    await verifyCaptainPassword(user, captainConfirmPassword);

    const membership = await models.TeamMember.findOne({ where: { user_id: user.id } });
    if (!membership) throw new NotTeamMemberError();
    if (membership.role !== 'captain') throw new NotTeamCaptainError();

    if (targetUserId === user.id) throw new CaptainCannotLeaveError();

    const target = await models.TeamMember.findOne({
        where: { team_id: membership.team_id, user_id: targetUserId },
    });
    if (!target) throw new NotFoundError('Membre de l\'équipe');

    const targetUser = await models.User.findByPk(targetUserId);

    await models.sequelize.transaction(async (tx) => {
        await target.destroy({ transaction: tx });
        await models.TeamActivity.create({
            team_id: membership.team_id,
            actor_id: user.id,
            type: 'MEMBER_KICKED',
            message: `${targetUser?.username || 'Un membre'} a été exclu de l'équipe.`,
            metadata_json: { targetUserId },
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

// ============================================
// DISSOLUTION
// ============================================

async function dissolveTeam({ user, captainConfirmPassword, confirmTeamName }) {
    await verifyCaptainPassword(user, captainConfirmPassword);

    const membership = await models.TeamMember.findOne({ where: { user_id: user.id } });
    if (!membership) throw new NotTeamMemberError();
    if (membership.role !== 'captain') throw new NotTeamCaptainError();

    const team = membership.Team || await models.Team.findByPk(membership.team_id);
    if (team.name !== confirmTeamName) {
        throw new AuthInvalidCredentialsError();
    }

    const memberIds = (await models.TeamMember.findAll({
        where: { team_id: team.id },
        attributes: ['user_id'],
        raw: true,
    })).map(m => m.user_id);

    await models.sequelize.transaction(async (tx) => {
        await models.Team.update(
            { dissolved_at: new Date() },
            { where: { id: team.id }, transaction: tx }
        );
        // Les membres sont libérés (FK CASCADE sur TeamMember si suppression,
        // mais ici on garde l'historique : on supprime les memberships)
        await models.TeamMember.destroy({
            where: { team_id: team.id },
            transaction: tx,
        });
    });

    // Notifications en cascade + annulation des demandes/invitations
    for (const uid of memberIds) {
        await notificationService.create({
            userId: uid,
            type: 'TEAM_DISSOLVED',
            title: 'Équipe dissoute',
            message: `L'équipe ${team.name} a été dissoute.`,
            severity: 'warning',
            payload: { teamId: team.id },
        });
    }

    const { JoinRequest, Invitation } = models;
    await JoinRequest.update(
        { status: 'expired' },
        { where: { team_id: team.id, status: 'pending' } }
    );
    await Invitation.update(
        { status: 'expired' },
        { where: { team_id: team.id, status: 'pending' } }
    );

    // ✅ Notifie le membershipService de la dissolution
    await membershipService.onTeamDissolved(team.id);

    logger.security(`Équipe dissoute: ${team.name} (${team.id}) par ${user.id}`);

    return { teamId: team.id };
}

// ============================================
// ACTIVITÉ
// ============================================

async function getTeamActivity(userId, limit = 50) {
    const membership = await models.TeamMember.findOne({ where: { user_id: userId } });
    if (!membership) throw new NotTeamMemberError();

    const activities = await models.TeamActivity.findAll({
        where: { team_id: membership.team_id },
        include: [{ model: models.User, as: 'actor', attributes: ['id', 'username'] }],
        order: [['created_at', 'DESC']],
        limit,
    });

    return activities.map(a => ({
        id: a.id,
        type: a.type,
        actorUsername: a.actor?.username,
        message: a.message,
        metadata: a.metadata_json,
        timestamp: a.created_at,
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
    logActivity,
    countMembers,
};