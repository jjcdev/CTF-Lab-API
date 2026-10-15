const { Op } = require('sequelize');
const sequelize = require('sequelize');

const models = require('../models');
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
    InvitationExpiredError,
    ChallengeCompositionLockedError,
} = require('../lib/errors');

const constants = require('../lib/constants');

// ============================================
// CONSTANTES
// ============================================
const JOIN_REQUEST_EXPIRY_MS = constants.EXPIRY.joinRequest;      // 30 min
const INVITATION_EXPIRY_MS = constants.EXPIRY.invitation;         // 30 min
const JOIN_RATE_LIMIT_WINDOW = 60;                                // 60s
const JOIN_RATE_LIMIT_MAX = 3;                                    // 3 demandes / minute

// ============================================
// HELPERS
// ============================================

/**
 * Compte les membres actifs d'une équipe
 */
async function countTeamMembers(teamId) {
    return models.TeamMember.count({ where: { team_id: teamId } });
}

/**
 * Récupère les challenges actifs avec composition figée
 */
async function getActiveLockedChallenges(teamId) {
    const starts = await models.ChallengeStart.findAll({
        where: {
            team_id: teamId,
            composition_locked: true,
        },
        include: [{
            model: models.Challenge,
            attributes: ['id', 'title'],
        }],
    });

    return starts.map(s => ({
        challengeId: s.challenge_id,
        title: s.challenge?.title,
        allowLateJoin: s.challenge?.target_config_json?.teamConstraints?.allowLateJoin ?? true,
        compositionLocked: true,
    })).filter(c => !c.allowLateJoin);
}

/**
 * Vérifie les contraintes avant adhésion
 */
async function checkJoinConstraints(teamId) {
    const team = await models.Team.findByPk(teamId);
    if (!team || team.dissolved_at) {
        return { allowed: false, reason: 'Équipe inexistante ou dissoute' };
    }

    const memberCount = await countTeamMembers(teamId);
    const globalMax = parseInt((await models.Setting.findByPk('max_members_per_team'))?.value || config.ctf.defaultMaxMembersPerTeam, 10);
    const effectiveMax = Math.min(team.max_members, globalMax);

    const checks = {
        globalMaxMembersReached: memberCount >= globalMax,
        teamMaxMembersReached: memberCount >= team.max_members,
        activeChallengeConstraints: await getActiveLockedChallenges(teamId),
    };

    const warnings = [];
    if (checks.activeChallengeConstraints.length > 0) {
        checks.activeChallengeConstraints.forEach(c => {
            warnings.push(`Le challenge '${c.title}' a une composition figée.`);
        });
    }
    if (checks.teamMaxMembersReached) {
        warnings.push('L\'équipe a atteint son nombre maximum de membres.');
    }

    return { checks, warnings, effectiveMax, memberCount };
}

/**
 * Expire automatiquement les demandes/invitations périmées (lazy)
 */
async function expireStaleRequests() {
    const now = new Date();

    // Demandes pending expirées
    const [expiredRequests] = await models.JoinRequest.update(
        { status: 'expired' },
        {
            where: {
                status: 'pending',
                expires_at: { [Op.lt]: now },
            },
        }
    );

    // Invitations pending expirées
    const [expiredInvitations] = await models.Invitation.update(
        { status: 'expired' },
        {
            where: {
                status: 'pending',
                expires_at: { [Op.lt]: now },
            },
        }
    );

    if (expiredRequests > 0 || expiredInvitations > 0) {
        logger.info(`Expiration lazy: ${expiredRequests} demandes, ${expiredInvitations} invitations`);
    }

    return { expiredRequests, expiredInvitations };
}

// ============================================
// POST /teams/join — Créer une demande
// ============================================
async function requestJoin({ user, teamId, joinCode, message }) {
    // 0. Expiration lazy
    await expireStaleRequests();

    // 1. Rate limiting (3 demandes / minute)
    const rateKey = `join:req:${user.id}`;
    const rateCount = await incrWithTTL(rateKey, JOIN_RATE_LIMIT_WINDOW);
    if (rateCount > JOIN_RATE_LIMIT_MAX) {
        const { JoinRequestRateLimitedError } = require('../lib/errors');
        throw new JoinRequestRateLimitedError(JOIN_RATE_LIMIT_WINDOW);
    }

    // 2. Déjà dans une équipe ?
    const existingMembership = await models.TeamMember.findOne({
        where: { user_id: user.id },
    });
    if (existingMembership) throw new AlreadyInTeamError();

    // 3. Vérifier équipe
    const team = await models.Team.findByPk(teamId);
    if (!team || team.dissolved_at) throw new NotFoundError('Équipe');

    // 4. Vérifier joinCode si requis
    if (team.join_code && team.join_code !== joinCode) {
        throw new AuthInvalidCredentialsError();
    }

    // 5. Vérifier contraintes
    const { checks, warnings, effectiveMax, memberCount } = await checkJoinConstraints(teamId);
    if (checks.teamMaxMembersReached || checks.globalMaxMembersReached) {
        throw new TeamFullError();
    }

    // 6. Vérifier demande pending existante
    const existingRequest = await models.JoinRequest.findOne({
        where: {
            requester_id: user.id,
            team_id: teamId,
            status: 'pending',
        },
    });
    if (existingRequest) {
        const { JoinRequestAlreadyDecidedError } = require('../lib/errors');
        throw new JoinRequestAlreadyDecidedError();
    }

    // 7. Créer la demande
    const expiresAt = new Date(Date.now() + JOIN_REQUEST_EXPIRY_MS);
    const joinRequest = await models.JoinRequest.create({
        team_id: teamId,
        requester_id: user.id,
        message: message || null,
        status: 'pending',
        expires_at: expiresAt,
    });

    // 8. Notification au capitaine
    await notificationService.create({
        userId: team.captain_id,
        type: 'JOIN_REQUEST_RECEIVED',
        title: 'Nouvelle demande d\'adhésion',
        message: `${user.username} souhaite rejoindre ${team.name}.`,
        severity: 'info',
        payload: { requestId: joinRequest.id, teamId },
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
            expiresAt: joinRequest.expires_at,
        },
        checks,
        warnings,
    };
}

// ============================================
// GET /users/me/join-requests
// ============================================
async function getMyJoinRequests(userId) {
    await expireStaleRequests();

    const requests = await models.JoinRequest.findAll({
        where: { requester_id: userId },
        include: [{
            model: models.Team,
            attributes: ['id', 'name', 'logo_url'],
        }],
        order: [['created_at', 'DESC']],
    });

    return requests
        .filter(r => r.Team && !r.Team.dissolved_at)
        .map(r => ({
            id: r.id,
            teamId: r.team_id,
            teamName: r.Team.name,
            teamLogoUrl: r.Team.logo_url,
            status: r.status,
            createdAt: r.created_at,
            expiresAt: r.expires_at,
        }));
}

// ============================================
// DELETE /users/me/join-requests/:requestId
// ============================================
async function cancelMyJoinRequest({ userId, requestId }) {
    const request = await models.JoinRequest.findOne({
        where: { id: requestId, requester_id: userId },
    });

    if (!request) throw new NotFoundError('Demande');
    if (request.status !== 'pending') {
        const { JoinRequestAlreadyDecidedError } = require('../lib/errors');
        throw new JoinRequestAlreadyDecidedError();
    }

    await request.update({ status: 'cancelled' });
    logger.info(`Demande annulée: ${requestId} par ${userId}`);

    return { id: requestId, status: 'cancelled' };
}

// ============================================
// GET /teams/me/join-requests (capitaine)
// ============================================
async function getTeamJoinRequests(userId) {
    await expireStaleRequests();

    const membership = await models.TeamMember.findOne({
        where: { user_id: userId, role: 'captain' },
    });
    if (!membership) throw new NotTeamCaptainError();

    const requests = await models.JoinRequest.findAll({
        where: {
            team_id: membership.team_id,
            status: 'pending',
        },
        include: [{
            model: models.User,
            as: 'requester',
            attributes: ['id', 'username', 'full_name', 'avatar_url'],
        }],
        order: [['created_at', 'ASC']],
    });

    // Enrichir avec les stats de chaque demandeur
    const enriched = await Promise.all(requests.map(async r => {
        const requester = r.requester;
        const submissions = await models.Submission.findAll({
            where: { user_id: requester.id, is_correct: true },
            attributes: ['challenge_id', 'points_earned'],
        });
        const totalPoints = submissions.reduce((s, x) => s + x.points_earned, 0);
        const solvedCount = new Set(submissions.map(s => s.challenge_id)).size;

        return {
            id: r.id,
            requester: {
                id: requester.id,
                username: requester.username,
                fullName: requester.full_name,
                avatarUrl: requester.avatar_url,
                totalPoints,
                solvedCount,
            },
            message: r.message,
            status: r.status,
            createdAt: r.created_at,
        };
    }));

    return {
        teamId: membership.team_id,
        pendingCount: enriched.length,
        requests: enriched,
    };
}

// ============================================
// POST /teams/me/join-requests/:requestId/approve
// ============================================
async function approveJoinRequest({ captainUser, requestId, captainConfirmPassword }) {
    await teamService.verifyCaptainPassword(captainUser, captainConfirmPassword);

    const membership = await models.TeamMember.findOne({
        where: { user_id: captainUser.id, role: 'captain' },
    });
    if (!membership) throw new NotTeamCaptainError();

    await expireStaleRequests();

    const request = await models.JoinRequest.findOne({
        where: { id: requestId, team_id: membership.team_id },
        include: [{ model: models.User, as: 'requester' }],
    });

    if (!request) throw new NotFoundError('Demande');
    if (request.status !== 'pending') {
        const { JoinRequestAlreadyDecidedError } = require('../lib/errors');
        throw new JoinRequestAlreadyDecidedError();
    }
    if (new Date(request.expires_at) < new Date()) {
        await request.update({ status: 'expired' });
        throw new JoinRequestExpiredError();
    }

    // Vérifier max members
    const memberCount = await countTeamMembers(membership.team_id);
    const team = await models.Team.findByPk(membership.team_id);
    const globalMax = parseInt((await models.Setting.findByPk('max_members_per_team'))?.value || config.ctf.defaultMaxMembersPerTeam, 10);
    const effectiveMax = Math.min(team.max_members, globalMax);

    if (memberCount >= effectiveMax) {
        await request.update({ status: 'rejected', decision_reason: 'TEAM_FULL' });
        throw new TeamFullError();
    }

    // Transaction : approuver + annuler autres demandes + annuler invitations
    const result = await models.sequelize.transaction(async (tx) => {
        // 1. Approuver la demande
        await request.update({
            status: 'approved',
            decided_by: captainUser.id,
            decided_at: new Date(),
        }, { transaction: tx });

        // 2. Créer la membership
        await models.TeamMember.create({
            team_id: membership.team_id,
            user_id: request.requester_id,
            role: 'member',
        }, { transaction: tx });

        // 3. Annuler toutes les autres demandes pending du demandeur
        await models.JoinRequest.update(
            { status: 'cancelled' },
            {
                where: {
                    requester_id: request.requester_id,
                    status: 'pending',
                    id: { [Op.ne]: request.id },
                },
                transaction: tx,
            }
        );

        // 4. Annuler toutes les invitations reçues par le demandeur
        await models.Invitation.update(
            { status: 'cancelled' },
            {
                where: {
                    target_user_id: request.requester_id,
                    status: 'pending',
                },
                transaction: tx,
            }
        );

        // 5. Log activité
        await models.TeamActivity.create({
            team_id: membership.team_id,
            actor_id: request.requester_id,
            type: 'MEMBER_JOINED',
            message: `${request.requester.username} a rejoint l'équipe.`,
        }, { transaction: tx });

        return request;
    });

    // Notifications
    await notificationService.create({
        userId: request.requester_id,
        type: 'JOIN_REQUEST_APPROVED',
        title: 'Demande approuvée',
        message: `Vous avez rejoint ${team.name}.`,
        severity: 'success',
        payload: { teamId: team.id },
    });

    logger.info(`Demande approuvée: ${requestId} → ${request.requester.username} rejoint ${team.name}`);

    const newCount = await countTeamMembers(membership.team_id);

    return {
        joinRequest: {
            id: request.id,
            status: 'approved',
            decidedAt: request.decided_at,
        },
        team: {
            id: team.id,
            membersCount: newCount,
            maxMembers: team.max_members,
        },
    };
}

// ============================================
// POST /teams/me/join-requests/:requestId/reject
// ============================================
async function rejectJoinRequest({ captainUser, requestId, captainConfirmPassword, reason }) {
    await teamService.verifyCaptainPassword(captainUser, captainConfirmPassword);

    const membership = await models.TeamMember.findOne({
        where: { user_id: captainUser.id, role: 'captain' },
    });
    if (!membership) throw new NotTeamCaptainError();

    const request = await models.JoinRequest.findOne({
        where: { id: requestId, team_id: membership.team_id },
        include: [{ model: models.User, as: 'requester' }],
    });

    if (!request) throw new NotFoundError('Demande');
    if (request.status !== 'pending') {
        const { JoinRequestAlreadyDecidedError } = require('../lib/errors');
        throw new JoinRequestAlreadyDecidedError();
    }

    await request.update({
        status: 'rejected',
        decided_by: captainUser.id,
        decision_reason: reason || null,
        decided_at: new Date(),
    });

    const team = await models.Team.findByPk(membership.team_id);

    await notificationService.create({
        userId: request.requester_id,
        type: 'JOIN_REQUEST_REJECTED',
        title: 'Demande refusée',
        message: `Votre demande pour rejoindre ${team.name} a été refusée.${reason ? ` Raison : ${reason}` : ''}`,
        severity: 'warning',
        payload: { teamId: team.id },
    });

    logger.info(`Demande rejetée: ${requestId} par ${captainUser.id}`);

    return { success: true };
}

// ============================================
// POST /teams/me/join-requests/bulk-approve
// ============================================
async function bulkApproveJoinRequests({ captainUser, requestIds, captainConfirmPassword }) {
    await teamService.verifyCaptainPassword(captainUser, captainConfirmPassword);

    const membership = await models.TeamMember.findOne({
        where: { user_id: captainUser.id, role: 'captain' },
    });
    if (!membership) throw new NotTeamCaptainError();

    await expireStaleRequests();

    const team = await models.Team.findByPk(membership.team_id);
    const memberCount = await countTeamMembers(membership.team_id);
    const globalMax = parseInt((await models.Setting.findByPk('max_members_per_team'))?.value || config.ctf.defaultMaxMembersPerTeam, 10);
    const effectiveMax = Math.min(team.max_members, globalMax);

    const approved = [];
    const failed = [];
    let currentCount = memberCount;

    for (const requestId of requestIds) {
        try {
            if (currentCount >= effectiveMax) {
                failed.push({ requestId, reason: 'TEAM_FULL' });
                continue;
            }

            const result = await approveJoinRequest({
                captainUser,
                requestId,
                captainConfirmPassword, // déjà vérifié
            });
            approved.push(requestId);
            currentCount++;
        } catch (err) {
            failed.push({ requestId, reason: err.code || 'UNKNOWN' });
        }
    }

    return { approved, failed };
}

// ============================================
// POST /teams/me/join-requests/:id/expire-now
// ============================================
async function expireJoinRequestNow({ captainUser, requestId, captainConfirmPassword }) {
    await teamService.verifyCaptainPassword(captainUser, captainConfirmPassword);

    const membership = await models.TeamMember.findOne({
        where: { user_id: captainUser.id, role: 'captain' },
    });
    if (!membership) throw new NotTeamCaptainError();

    const request = await models.JoinRequest.findOne({
        where: { id: requestId, team_id: membership.team_id },
    });

    if (!request) throw new NotFoundError('Demande');
    if (request.status !== 'pending') {
        const { JoinRequestAlreadyDecidedError } = require('../lib/errors');
        throw new JoinRequestAlreadyDecidedError();
    }

    await request.update({ status: 'expired' });

    logger.info(`Demande expirée manuellement: ${requestId}`);

    return { success: true };
}

// ============================================
// POST /teams/me/invitations — Envoyer une invitation
// ============================================
async function sendInvitation({ captainUser, targetUserId, message, captainConfirmPassword }) {
    await teamService.verifyCaptainPassword(captainUser, captainConfirmPassword);

    const membership = await models.TeamMember.findOne({
        where: { user_id: captainUser.id, role: 'captain' },
    });
    if (!membership) throw new NotTeamCaptainError();

    const team = await models.Team.findByPk(membership.team_id);

    // Vérifier cible
    const target = await models.User.findByPk(targetUserId);
    if (!target) throw new NotFoundError('Utilisateur');
    if (target.is_banned) throw new AuthInvalidCredentialsError();

    // Déjà dans une équipe ?
    const targetMembership = await models.TeamMember.findOne({
        where: { user_id: targetUserId },
    });
    if (targetMembership) throw new AlreadyInTeamError();

    // Invitation pending existante ?
    const existing = await models.Invitation.findOne({
        where: {
            team_id: membership.team_id,
            target_user_id: targetUserId,
            status: 'pending',
        },
    });
    if (existing) {
        const { JoinRequestAlreadyDecidedError } = require('../lib/errors');
        throw new JoinRequestAlreadyDecidedError();
    }

    const expiresAt = new Date(Date.now() + INVITATION_EXPIRY_MS);
    const invitation = await models.Invitation.create({
        team_id: membership.team_id,
        inviter_id: captainUser.id,
        target_user_id: targetUserId,
        message: message || null,
        status: 'pending',
        expires_at: expiresAt,
    });

    await notificationService.create({
        userId: targetUserId,
        type: 'INVITATION_RECEIVED',
        title: 'Invitation à rejoindre une équipe',
        message: `${captainUser.username} vous invite à rejoindre ${team.name}.${message ? ` Message : ${message}` : ''}`,
        severity: 'info',
        payload: { invitationId: invitation.id, teamId: team.id },
    });

    logger.info(`Invitation envoyée: ${captainUser.username} → ${target.username} (${invitation.id})`);

    return {
        invitation: {
            id: invitation.id,
            targetUserId,
            status: 'pending',
            createdAt: invitation.created_at,
            expiresAt: invitation.expires_at,
        },
    };
}

// ============================================
// GET /users/me/invitations
// ============================================
async function getMyInvitations(userId) {
    await expireStaleRequests();

    const invitations = await models.Invitation.findAll({
        where: { target_user_id: userId },
        include: [
            {
                model: models.Team,
                attributes: ['id', 'name', 'logo_url'],
            },
            {
                model: models.User,
                as: 'inviter',
                attributes: ['id', 'username'],
            },
        ],
        order: [['created_at', 'DESC']],
    });

    return invitations
        .filter(i => i.Team && !i.Team.dissolved_at)
        .map(i => ({
            id: i.id,
            teamId: i.team_id,
            teamName: i.Team.name,
            captainUsername: i.inviter?.username,
            message: i.message,
            status: i.status,
            createdAt: i.created_at,
        }));
}

// ============================================
// POST /users/me/invitations/:id/accept
// ============================================
async function acceptInvitation({ userId, invitationId }) {
    await expireStaleRequests();

    const invitation = await models.Invitation.findOne({
        where: { id: invitationId, target_user_id: userId },
        include: [{ model: models.Team }],
    });

    if (!invitation) throw new NotFoundError('Invitation');
    if (invitation.status !== 'pending') {
        const { JoinRequestAlreadyDecidedError } = require('../lib/errors');
        throw new JoinRequestAlreadyDecidedError();
    }
    if (new Date(invitation.expires_at) < new Date()) {
        await invitation.update({ status: 'expired' });
        throw new InvitationExpiredError();
    }

    // Déjà dans une équipe ?
    const existingMembership = await models.TeamMember.findOne({
        where: { user_id: userId },
    });
    if (existingMembership) throw new AlreadyInTeamError();

    const team = invitation.Team;

    // Vérifier max members
    const memberCount = await countTeamMembers(team.id);
    const globalMax = parseInt((await models.Setting.findByPk('max_members_per_team'))?.value || config.ctf.defaultMaxMembersPerTeam, 10);
    const effectiveMax = Math.min(team.max_members, globalMax);

    if (memberCount >= effectiveMax) {
        await invitation.update({ status: 'rejected', decision_reason: 'TEAM_FULL' });
        throw new TeamFullError();
    }

    // Transaction
    await models.sequelize.transaction(async (tx) => {
        // 1. Accepter l'invitation
        await invitation.update({
            status: 'accepted',
            decided_at: new Date(),
        }, { transaction: tx });

        // 2. Créer membership
        await models.TeamMember.create({
            team_id: team.id,
            user_id: userId,
            role: 'member',
        }, { transaction: tx });

        // 3. Annuler autres demandes pending
        await models.JoinRequest.update(
            { status: 'cancelled' },
            {
                where: { requester_id: userId, status: 'pending' },
                transaction: tx,
            }
        );

        // 4. Annuler autres invitations pending
        await models.Invitation.update(
            { status: 'cancelled' },
            {
                where: {
                    target_user_id: userId,
                    status: 'pending',
                    id: { [Op.ne]: invitation.id },
                },
                transaction: tx,
            }
        );

        // 5. Log activité
        const user = await models.User.findByPk(userId);
        await models.TeamActivity.create({
            team_id: team.id,
            actor_id: userId,
            type: 'MEMBER_JOINED',
            message: `${user.username} a rejoint l'équipe.`,
        }, { transaction: tx });
    });

    // Notifications
    const user = await models.User.findByPk(userId);
    await notificationService.create({
        userId,
        type: 'INVITATION_ACCEPTED',
        title: 'Invitation acceptée',
        message: `Vous avez rejoint ${team.name}.`,
        severity: 'success',
        payload: { teamId: team.id },
    });

    await notificationService.create({
        userId: team.captain_id,
        type: 'INVITATION_ACCEPTED',
        title: 'Invitation acceptée',
        message: `${user.username} a accepté votre invitation.`,
        severity: 'success',
        payload: { teamId: team.id, userId },
    });

    logger.info(`Invitation acceptée: ${invitationId} → ${user.username} rejoint ${team.name}`);

    return { success: true };
}

// ============================================
// POST /users/me/invitations/:id/reject
// ============================================
async function rejectInvitation({ userId, invitationId, reason }) {
    const invitation = await models.Invitation.findOne({
        where: { id: invitationId, target_user_id: userId },
        include: [{ model: models.Team }],
    });

    if (!invitation) throw new NotFoundError('Invitation');
    if (invitation.status !== 'pending') {
        const { JoinRequestAlreadyDecidedError } = require('../lib/errors');
        throw new JoinRequestAlreadyDecidedError();
    }

    await invitation.update({
        status: 'rejected',
        decided_at: new Date(),
    });

    const user = await models.User.findByPk(userId);
    await notificationService.create({
        userId: invitation.inviter_id,
        type: 'INVITATION_REJECTED',
        title: 'Invitation refusée',
        message: `${user.username} a refusé votre invitation.${reason ? ` Raison : ${reason}` : ''}`,
        severity: 'warning',
        payload: { teamId: invitation.team_id },
    });

    logger.info(`Invitation rejetée: ${invitationId} par ${userId}`);

    return { success: true };
}

// ============================================
// RÈGLES AUTOMATIQUES (appelées par d'autres services)
// ============================================

/**
 * Quand une équipe est dissoute → expirer toutes ses demandes/invitations
 */
async function onTeamDissolved(teamId) {
    await models.JoinRequest.update(
        { status: 'expired' },
        { where: { team_id: teamId, status: 'pending' } }
    );
    await models.Invitation.update(
        { status: 'expired' },
        { where: { team_id: teamId, status: 'pending' } }
    );
    logger.info(`Règle auto: demandes/invitations de l'équipe ${teamId} expirées`);
}

/**
 * Quand une équipe atteint maxMembers → rejeter toutes les demandes pending
 */
async function onTeamFull(teamId) {
    const [count] = await models.JoinRequest.update(
        { status: 'rejected', decision_reason: 'TEAM_FULL' },
        { where: { team_id: teamId, status: 'pending' } }
    );
    if (count > 0) {
        logger.info(`Règle auto: ${count} demandes rejetées (TEAM_FULL) pour ${teamId}`);
    }
}

module.exports = {
    requestJoin,
    getMyJoinRequests,
    cancelMyJoinRequest,
    getTeamJoinRequests,
    approveJoinRequest,
    rejectJoinRequest,
    bulkApproveJoinRequests,
    expireJoinRequestNow,
    sendInvitation,
    getMyInvitations,
    acceptInvitation,
    rejectInvitation,
    // Règles auto
    onTeamDissolved,
    onTeamFull,
    expireStaleRequests,
};