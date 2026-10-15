const { Op } = require('sequelize');
const { Team, TeamMember, User, JoinRequest, Invitation, TeamActivity, Setting, Submission } = require('../models');
const logger = require('../lib/logger');
const notificationService = require('./notificationService');
const teamService = require('./teamService');
const config = require('../config');
const { incrWithTTL } = require('../lib/redis');

const {
    NotFoundError,
    AlreadyInTeamError,
    NotTeamMemberError,
    NotTeamCaptainError,
    TeamFullError,
    AuthInvalidCredentialsError,
    JoinRequestExpiredError,
    JoinRequestAlreadyDecidedError,
    InvitationExpiredError
} = require('../lib/errors');

const JOIN_REQUEST_EXPIRY_MS = 30 * 60 * 1000;
const INVITATION_EXPIRY_MS = 30 * 60 * 1000;
const JOIN_RATE_LIMIT_WINDOW = 60;
const JOIN_RATE_LIMIT_MAX = 3;

async function expireStaleRequests() {
    const now = new Date();
    const [expiredRequests] = await JoinRequest.update(
        { status: 'expired' },
        { where: { status: 'pending', expires_at: { [Op.lt]: now } } }
    );
    const [expiredInvitations] = await Invitation.update(
        { status: 'expired' },
        { where: { status: 'pending', expires_at: { [Op.lt]: now } } }
    );
    if (expiredRequests > 0 || expiredInvitations > 0) {
        logger.info(`Expiration lazy: ${expiredRequests} demandes, ${expiredInvitations} invitations`);
    }
    return { expiredRequests, expiredInvitations };
}

async function requestJoin({ user, teamId, joinCode, message }) {
    await expireStaleRequests();

    const rateKey = `join:req:${user.id}`;
    const rateCount = await incrWithTTL(rateKey, JOIN_RATE_LIMIT_WINDOW);
    if (rateCount > JOIN_RATE_LIMIT_MAX) {
        const { JoinRequestRateLimitedError } = require('../lib/errors');
        throw new JoinRequestRateLimitedError(JOIN_RATE_LIMIT_WINDOW);
    }

    const existingMembership = await TeamMember.findOne({ where: { user_id: user.id } });
    if (existingMembership) throw new AlreadyInTeamError();

    const team = await Team.findByPk(teamId);
    if (!team || team.dissolved_at) throw new NotFoundError('Équipe');

    if (team.join_code && team.join_code !== joinCode) throw new AuthInvalidCredentialsError();

    const memberCount = await teamService.countTeamMembers(teamId);
    if (memberCount >= team.max_members) throw new TeamFullError();

    const existingRequest = await JoinRequest.findOne({ where: { requester_id: user.id, team_id: teamId, status: 'pending' } });
    if (existingRequest) throw new JoinRequestAlreadyDecidedError();

    const expiresAt = new Date(Date.now() + JOIN_REQUEST_EXPIRY_MS);
    const joinRequest = await JoinRequest.create({
        team_id: teamId,
        requester_id: user.id,
        message: message || null,
        status: 'pending',
        expires_at: expiresAt
    });

    await notificationService.create({
        userId: team.captain_id,
        type: 'JOIN_REQUEST_RECEIVED',
        title: 'Nouvelle demande d\'adhésion',
        message: `${user.username} souhaite rejoindre ${team.name}.`,
        severity: 'info',
        payload: { requestId: joinRequest.id, teamId }
    });

    logger.info(`Demande d'adhésion: ${user.username} → ${team.name} (${joinRequest.id})`);

    return {
        joinRequest: {
            id: joinRequest.id,
            teamId: team.id,
            teamName: team.name,
            requesterId: user.id,
            requesterUsername: user.username,
            status: joinRequest.status,
            message: joinRequest.message,
            createdAt: joinRequest.created_at,
            expiresAt: joinRequest.expires_at
        },
        checks: { globalMaxMembersReached: false, activeChallengeConstraints: [] },
        warnings: []
    };
}

async function getMyJoinRequests(userId) {
    await expireStaleRequests();
    const requests = await JoinRequest.findAll({
        where: { requester_id: userId },
        include: [{ model: Team, attributes: ['id', 'name', 'logo_url'] }],
        order: [['created_at', 'DESC']]
    });

    return requests.filter(r => r.Team && !r.Team.dissolved_at).map(r => ({
        id: r.id,
        teamId: r.team_id,
        teamName: r.Team.name,
        teamLogoUrl: r.Team.logo_url,
        status: r.status,
        createdAt: r.created_at,
        expiresAt: r.expires_at
    }));
}

async function cancelMyJoinRequest({ userId, requestId }) {
    const request = await JoinRequest.findOne({ where: { id: requestId, requester_id: userId } });
    if (!request) throw new NotFoundError('Demande');
    if (request.status !== 'pending') throw new JoinRequestAlreadyDecidedError();

    await request.update({ status: 'cancelled' });
    logger.info(`Demande annulée: ${requestId} par ${userId}`);
    return { id: requestId, status: 'cancelled' };
}

async function getTeamJoinRequests(userId) {
    await expireStaleRequests();
    const membership = await TeamMember.findOne({ where: { user_id: userId, role: 'captain' } });
    if (!membership) throw new NotTeamCaptainError();

    const requests = await JoinRequest.findAll({
        where: { team_id: membership.team_id, status: 'pending' },
        include: [{ model: User, as: 'requester', attributes: ['id', 'username', 'full_name', 'avatar_url'] }],
        order: [['created_at', 'ASC']]
    });

    const enriched = await Promise.all(requests.map(async r => {
        const requester = r.requester;
        const submissions = await Submission.findAll({ where: { user_id: requester.id, is_correct: true }, attributes: ['challenge_id', 'points_earned'] });
        const totalPoints = submissions.reduce((s, x) => s + x.points_earned, 0);
        const solvedCount = new Set(submissions.map(s => s.challenge_id)).size;

        return {
            id: r.id,
            requester: { id: requester.id, username: requester.username, fullName: requester.full_name, avatarUrl: requester.avatar_url, totalPoints, solvedCount },
            message: r.message,
            status: r.status,
            createdAt: r.created_at
        };
    }));

    return { teamId: membership.team_id, pendingCount: enriched.length, requests: enriched };
}

async function approveJoinRequest({ captainUser, requestId, captainConfirmPassword }) {
    await teamService.verifyCaptainPassword(captainUser, captainConfirmPassword);

    const membership = await TeamMember.findOne({ where: { user_id: captainUser.id, role: 'captain' } });
    if (!membership) throw new NotTeamCaptainError();

    await expireStaleRequests();

    const request = await JoinRequest.findOne({
        where: { id: requestId, team_id: membership.team_id },
        include: [{ model: User, as: 'requester' }]
    });

    if (!request) throw new NotFoundError('Demande');
    if (request.status !== 'pending') throw new JoinRequestAlreadyDecidedError();
    if (new Date(request.expires_at) < new Date()) {
        await request.update({ status: 'expired' });
        throw new JoinRequestExpiredError();
    }

    const memberCount = await teamService.countTeamMembers(membership.team_id);
    const team = await Team.findByPk(membership.team_id);
    if (memberCount >= team.max_members) {
        await request.update({ status: 'rejected', decision_reason: 'TEAM_FULL' });
        throw new TeamFullError();
    }

    await getSequelize().transaction(async (tx) => {
        await request.update({ status: 'approved', decided_by: captainUser.id, decided_at: new Date() }, { transaction: tx });
        await TeamMember.create({ team_id: membership.team_id, user_id: request.requester_id, role: 'member' }, { transaction: tx });
        await JoinRequest.update({ status: 'cancelled' }, { where: { requester_id: request.requester_id, status: 'pending', id: { [Op.ne]: request.id } }, transaction: tx });
        await Invitation.update({ status: 'cancelled' }, { where: { target_user_id: request.requester_id, status: 'pending' }, transaction: tx });
        await TeamActivity.create({ team_id: membership.team_id, actor_id: request.requester_id, type: 'MEMBER_JOINED', message: `${request.requester.username} a rejoint l'équipe.` }, { transaction: tx });
    });

    await notificationService.create({
        userId: request.requester_id,
        type: 'JOIN_REQUEST_APPROVED',
        title: 'Demande approuvée',
        message: `Vous avez rejoint ${team.name}.`,
        severity: 'success',
        payload: { teamId: team.id }
    });

    logger.info(`Demande approuvée: ${requestId} → ${request.requester.username} rejoint ${team.name}`);
    const newCount = await teamService.countTeamMembers(membership.team_id);

    return {
        joinRequest: { id: request.id, status: 'approved', decidedAt: request.decided_at },
        team: { id: team.id, membersCount: newCount, maxMembers: team.max_members }
    };
}

async function rejectJoinRequest({ captainUser, requestId, captainConfirmPassword, reason }) {
    await teamService.verifyCaptainPassword(captainUser, captainConfirmPassword);
    const membership = await TeamMember.findOne({ where: { user_id: captainUser.id, role: 'captain' } });
    if (!membership) throw new NotTeamCaptainError();

    const request = await JoinRequest.findOne({ where: { id: requestId, team_id: membership.team_id }, include: [{ model: User, as: 'requester' }] });
    if (!request) throw new NotFoundError('Demande');
    if (request.status !== 'pending') throw new JoinRequestAlreadyDecidedError();

    await request.update({ status: 'rejected', decided_by: captainUser.id, decision_reason: reason || null, decided_at: new Date() });
    const team = await Team.findByPk(membership.team_id);

    await notificationService.create({
        userId: request.requester_id,
        type: 'JOIN_REQUEST_REJECTED',
        title: 'Demande refusée',
        message: `Votre demande pour rejoindre ${team.name} a été refusée.${reason ? ` Raison : ${reason}` : ''}`,
        severity: 'warning',
        payload: { teamId: team.id }
    });

    logger.info(`Demande rejetée: ${requestId} par ${captainUser.id}`);
    return { success: true };
}

async function bulkApproveJoinRequests({ captainUser, requestIds, captainConfirmPassword }) {
    await teamService.verifyCaptainPassword(captainUser, captainConfirmPassword);
    const membership = await TeamMember.findOne({ where: { user_id: captainUser.id, role: 'captain' } });
    if (!membership) throw new NotTeamCaptainError();

    await expireStaleRequests();
    const team = await Team.findByPk(membership.team_id);
    const memberCount = await teamService.countTeamMembers(membership.team_id);
    
    const approved = [];
    const failed = [];
    let currentCount = memberCount;

    for (const requestId of requestIds) {
        try {
            if (currentCount >= team.max_members) {
                failed.push({ requestId, reason: 'TEAM_FULL' });
                continue;
            }
            await approveJoinRequest({ captainUser, requestId, captainConfirmPassword });
            approved.push(requestId);
            currentCount++;
        } catch (err) {
            failed.push({ requestId, reason: err.code || 'UNKNOWN' });
        }
    }
    return { approved, failed };
}

async function expireJoinRequestNow({ captainUser, requestId, captainConfirmPassword }) {
    await teamService.verifyCaptainPassword(captainUser, captainConfirmPassword);
    const membership = await TeamMember.findOne({ where: { user_id: captainUser.id, role: 'captain' } });
    if (!membership) throw new NotTeamCaptainError();

    const request = await JoinRequest.findOne({ where: { id: requestId, team_id: membership.team_id } });
    if (!request) throw new NotFoundError('Demande');
    if (request.status !== 'pending') throw new JoinRequestAlreadyDecidedError();

    await request.update({ status: 'expired' });
    logger.info(`Demande expirée manuellement: ${requestId}`);
    return { success: true };
}

async function sendInvitation({ captainUser, targetUserId, message, captainConfirmPassword }) {
    await teamService.verifyCaptainPassword(captainUser, captainConfirmPassword);
    const membership = await TeamMember.findOne({ where: { user_id: captainUser.id, role: 'captain' } });
    if (!membership) throw new NotTeamCaptainError();

    const team = await Team.findByPk(membership.team_id);
    const target = await User.findByPk(targetUserId);
    if (!target) throw new NotFoundError('Utilisateur');
    if (target.is_banned) throw new AuthInvalidCredentialsError();

    const targetMembership = await TeamMember.findOne({ where: { user_id: targetUserId } });
    if (targetMembership) throw new AlreadyInTeamError();

    const existing = await Invitation.findOne({ where: { team_id: membership.team_id, target_user_id: targetUserId, status: 'pending' } });
    if (existing) throw new JoinRequestAlreadyDecidedError();

    const expiresAt = new Date(Date.now() + INVITATION_EXPIRY_MS);
    const invitation = await Invitation.create({
        team_id: membership.team_id,
        inviter_id: captainUser.id,
        target_user_id: targetUserId,
        message: message || null,
        status: 'pending',
        expires_at: expiresAt
    });

    await notificationService.create({
        userId: targetUserId,
        type: 'INVITATION_RECEIVED',
        title: 'Invitation à rejoindre une équipe',
        message: `${captainUser.username} vous invite à rejoindre ${team.name}.${message ? ` Message : ${message}` : ''}`,
        severity: 'info',
        payload: { invitationId: invitation.id, teamId: team.id }
    });

    logger.info(`Invitation envoyée: ${captainUser.username} → ${target.username} (${invitation.id})`);
    return { invitation: { id: invitation.id, targetUserId, status: 'pending', createdAt: invitation.created_at, expiresAt: invitation.expires_at } };
}

async function getMyInvitations(userId) {
    await expireStaleRequests();
    const invitations = await Invitation.findAll({
        where: { target_user_id: userId },
        include: [{ model: Team, attributes: ['id', 'name', 'logo_url'] }, { model: User, as: 'inviter', attributes: ['id', 'username'] }],
        order: [['created_at', 'DESC']]
    });

    return invitations.filter(i => i.Team && !i.Team.dissolved_at).map(i => ({
        id: i.id,
        teamId: i.team_id,
        teamName: i.Team.name,
        captainUsername: i.inviter?.username,
        message: i.message,
        status: i.status,
        createdAt: i.created_at
    }));
}

async function acceptInvitation({ userId, invitationId }) {
    await expireStaleRequests();
    const invitation = await Invitation.findOne({ where: { id: invitationId, target_user_id: userId }, include: [{ model: Team }] });
    if (!invitation) throw new NotFoundError('Invitation');
    if (invitation.status !== 'pending') throw new JoinRequestAlreadyDecidedError();
    if (new Date(invitation.expires_at) < new Date()) {
        await invitation.update({ status: 'expired' });
        throw new InvitationExpiredError();
    }

    const existingMembership = await TeamMember.findOne({ where: { user_id: userId } });
    if (existingMembership) throw new AlreadyInTeamError();

    const team = invitation.Team;
    const memberCount = await teamService.countTeamMembers(team.id);
    if (memberCount >= team.max_members) {
        await invitation.update({ status: 'rejected', decision_reason: 'TEAM_FULL' });
        throw new TeamFullError();
    }

    await getSequelize().transaction(async (tx) => {
        await invitation.update({ status: 'accepted', decided_at: new Date() }, { transaction: tx });
        await TeamMember.create({ team_id: team.id, user_id: userId, role: 'member' }, { transaction: tx });
        await JoinRequest.update({ status: 'cancelled' }, { where: { requester_id: userId, status: 'pending' }, transaction: tx });
        await Invitation.update({ status: 'cancelled' }, { where: { target_user_id: userId, status: 'pending', id: { [Op.ne]: invitation.id } }, transaction: tx });
        
        const user = await User.findByPk(userId);
        await TeamActivity.create({ team_id: team.id, actor_id: userId, type: 'MEMBER_JOINED', message: `${user.username} a rejoint l'équipe.` }, { transaction: tx });
    });

    const user = await User.findByPk(userId);
    await notificationService.create({ userId, type: 'INVITATION_ACCEPTED', title: 'Invitation acceptée', message: `Vous avez rejoint ${team.name}.`, severity: 'success', payload: { teamId: team.id } });
    await notificationService.create({ userId: team.captain_id, type: 'INVITATION_ACCEPTED', title: 'Invitation acceptée', message: `${user.username} a accepté votre invitation.`, severity: 'success', payload: { teamId: team.id, userId } });

    logger.info(`Invitation acceptée: ${invitationId} → ${user.username} rejoint ${team.name}`);
    return { success: true };
}

async function rejectInvitation({ userId, invitationId, reason }) {
    const invitation = await Invitation.findOne({ where: { id: invitationId, target_user_id: userId }, include: [{ model: Team }] });
    if (!invitation) throw new NotFoundError('Invitation');
    if (invitation.status !== 'pending') throw new JoinRequestAlreadyDecidedError();

    await invitation.update({ status: 'rejected', decided_at: new Date() });
    const user = await User.findByPk(userId);
    
    await notificationService.create({
        userId: invitation.inviter_id,
        type: 'INVITATION_REJECTED',
        title: 'Invitation refusée',
        message: `${user.username} a refusé votre invitation.${reason ? ` Raison : ${reason}` : ''}`,
        severity: 'warning',
        payload: { teamId: invitation.team_id }
    });

    logger.info(`Invitation rejetée: ${invitationId} par ${userId}`);
    return { success: true };
}

async function onTeamDissolved(teamId) {
    await JoinRequest.update({ status: 'expired' }, { where: { team_id: teamId, status: 'pending' } });
    await Invitation.update({ status: 'expired' }, { where: { team_id: teamId, status: 'pending' } });
    logger.info(`Règle auto: demandes/invitations de l'équipe ${teamId} expirées`);
}

async function onTeamFull(teamId) {
    const [count] = await JoinRequest.update({ status: 'rejected', decision_reason: 'TEAM_FULL' }, { where: { team_id: teamId, status: 'pending' } });
    if (count > 0) logger.info(`Règle auto: ${count} demandes rejetées (TEAM_FULL) pour ${teamId}`);
}

module.exports = {
    requestJoin, getMyJoinRequests, cancelMyJoinRequest, getTeamJoinRequests, approveJoinRequest,
    rejectJoinRequest, bulkApproveJoinRequests, expireJoinRequestNow, sendInvitation, getMyInvitations,
    acceptInvitation, rejectInvitation, onTeamDissolved, onTeamFull, expireStaleRequests
};