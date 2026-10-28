const { Op } = require('sequelize');
const bcrypt = require('bcrypt');
const { Team, TeamMember, User, JoinRequest, Invitation, TeamActivity } = require('../models');
const teamService = require('./teamService');
const notificationService = require('./notificationService');
const logger = require('../lib/logger');
const {
    NotFoundError, AlreadyInTeamError, TeamFullError, JoinRequestAlreadyDecidedError,
    JoinRequestExpiredError, AuthInvalidCredentialsError, NotTeamCaptainError,
    InvitationExpiredError, NotTeamMemberError, CaptainCannotLeaveError,
} = require('../lib/errors');

const JOIN_REQUEST_TTL_MS = 30 * 60 * 1000;
const INVITATION_TTL_MS = 30 * 60 * 1000;

async function safeNotify({ userId, type, title, message, severity = 'info', payload }) {
    if (!userId) return;
    try {
        await notificationService.create({ userId, type, title, message, severity, payload });
    } catch (err) {
        logger.warn('Échec notification', { error: err.message, userId, type });
    }
}

const membershipService = {
    async requestJoin({ user, teamId, joinCode, message }) {
        if (!user?.id) throw new NotTeamMemberError();
        const team = await teamService.getTeamById(teamId);
        if (team?.dissolved_at) throw new NotFoundError('Équipe');
        if (await TeamMember.findOne({ where: { user_id: user.id } })) throw new AlreadyInTeamError();
        if (await teamService.isTeamFull(teamId)) throw new TeamFullError();
        if (await JoinRequest.findOne({
            where: { requester_id: user.id, team_id: teamId, status: 'pending', expires_at: { [Op.gt]: new Date() } },
        })) {
            throw new JoinRequestAlreadyDecidedError();
        }
        if (!(await teamService.validateJoinCode(teamId, joinCode))) throw new AuthInvalidCredentialsError();

        const joinRequest = await JoinRequest.create({
            requester_id: user.id,
            team_id: teamId,
            message: message || null,
            status: 'pending',
            expires_at: new Date(Date.now() + JOIN_REQUEST_TTL_MS),
        });

        await safeNotify({
            userId: team.captain_id,
            type: 'JOIN_REQUEST_RECEIVED',
            title: 'Nouvelle demande',
            message: `${user.username} souhaite rejoindre votre équipe.`,
            payload: { requestId: joinRequest.id, requesterId: user.id, teamId },
        });

        return {
            joinRequest: {
                id: joinRequest.id,
                teamId,
                teamName: team.name,
                requesterUsername: user.username,
                status: 'pending',
                createdAt: joinRequest.created_at,
                expiresAt: joinRequest.expires_at,
            },
            checks: { globalMaxMembersReached: false, activeChallengeConstraints: [] },
            warnings: [],
        };
    },

    async approveJoinRequest({ captainUser, requestId, captainConfirmPassword }) {
        if (!captainUser?.id) throw new NotTeamCaptainError();
        const request = await JoinRequest.findByPk(requestId, {
            include: [{ model: Team, as: 'Team' }, { model: User, as: 'requester', attributes: ['id', 'username'] }],
        });
        if (!request) throw new NotFoundError('Demande');
        if (request.status !== 'pending') throw new JoinRequestAlreadyDecidedError();
        if (new Date(request.expires_at) < new Date()) throw new JoinRequestExpiredError();
        if (!(await teamService.isCaptain(captainUser.id, request.team_id))) throw new NotTeamCaptainError();

        const captainHash = await teamService.getCaptainPassword(request.team_id);
        if (!(await bcrypt.compare(captainConfirmPassword, captainHash))) throw new AuthInvalidCredentialsError();
        if (await teamService.isTeamFull(request.team_id)) throw new TeamFullError();

        const tx = await Team.sequelize.transaction();
        try {
            await TeamMember.create({ team_id: request.team_id, user_id: request.requester_id, role: 'member' }, { transaction: tx });
            await request.update({ status: 'approved', decided_at: new Date() }, { transaction: tx });
            await JoinRequest.update({ status: 'cancelled' }, {
                where: { requester_id: request.requester_id, id: { [Op.ne]: request.id }, status: 'pending' },
                transaction: tx,
            });
            await Invitation.update({ status: 'cancelled' }, {
                where: { target_user_id: request.requester_id, status: 'pending' },
                transaction: tx,
            });
            await tx.commit();

            await safeNotify({
                userId: request.requester_id,
                type: 'JOIN_REQUEST_APPROVED',
                title: 'Demande approuvée',
                message: 'Vous avez rejoint l\'équipe.',
                payload: { teamId: request.team_id },
            });

            return {
                success: true,
                joinRequest: {
                    id: request.id,
                    status: 'approved',
                    requesterUsername: request.requester?.username,
                    decidedAt: new Date().toISOString(),
                },
                team: { id: request.team_id },
            };
        } catch (err) {
            await tx.rollback();
            throw err;
        }
    },

    async rejectJoinRequest({ captainUser, requestId, captainConfirmPassword, reason }) {
        if (!captainUser?.id) throw new NotTeamCaptainError();
        const request = await JoinRequest.findByPk(requestId, { include: [{ model: Team, as: 'Team' }] });
        if (!request || request.status !== 'pending') throw new JoinRequestAlreadyDecidedError();
        if (!(await teamService.isCaptain(captainUser.id, request.team_id))) throw new NotTeamCaptainError();

        const captainHash = await teamService.getCaptainPassword(request.team_id);
        if (!(await bcrypt.compare(captainConfirmPassword, captainHash))) throw new AuthInvalidCredentialsError();

        await request.update({ status: 'rejected', decided_at: new Date() });
        await safeNotify({
            userId: request.requester_id,
            type: 'JOIN_REQUEST_REJECTED',
            title: 'Demande rejetée',
            message: reason || 'Votre demande a été rejetée.',
            payload: { teamId: request.team_id },
        });
        return { success: true };
    },

    async cancelMyJoinRequest({ userId, requestId }) {
        const request = await JoinRequest.findOne({ where: { id: requestId, requester_id: userId } });
        if (!request || request.status !== 'pending') throw new JoinRequestAlreadyDecidedError();
        await request.update({ status: 'cancelled' });
        return { success: true };
    },

    async sendInvitation({ captainUser, targetUserId, message, captainConfirmPassword }) {
        if (!captainUser?.id) throw new NotTeamCaptainError();
        const membership = await TeamMember.findOne({ where: { user_id: captainUser.id, role: 'captain' } });
        if (!membership) throw new NotTeamCaptainError();

        const captainHash = await teamService.getCaptainPassword(membership.team_id);
        if (!(await bcrypt.compare(captainConfirmPassword, captainHash))) throw new AuthInvalidCredentialsError();

        const target = await User.findByPk(targetUserId);
        if (!target || target.is_banned) throw new NotFoundError('Utilisateur');
        if (await TeamMember.findOne({ where: { user_id: targetUserId } })) throw new AlreadyInTeamError();
        if (await Invitation.findOne({ where: { team_id: membership.team_id, target_user_id: targetUserId, status: 'pending' } })) {
            throw new JoinRequestAlreadyDecidedError();
        }

        const invitation = await Invitation.create({
            team_id: membership.team_id,
            inviter_id: captainUser.id,
            target_user_id: targetUserId,
            message: message || null,
            status: 'pending',
            expires_at: new Date(Date.now() + INVITATION_TTL_MS),
        });

        const team = await Team.findByPk(membership.team_id);
        await safeNotify({
            userId: targetUserId,
            type: 'INVITATION_RECEIVED',
            title: 'Invitation',
            message: `${captainUser.username} vous invite à rejoindre ${team.name}.`,
            payload: { invitationId: invitation.id, teamId: team.id },
        });

        return {
            invitation: {
                id: invitation.id,
                targetUserId,
                status: 'pending',
                createdAt: invitation.created_at,
                expiresAt: invitation.expires_at,
            },
        };
    },

    async acceptInvitation({ userId, invitationId }) {
        const invitation = await Invitation.findByPk(invitationId, { include: [{ model: Team, as: 'Team' }] });
        if (!invitation || invitation.status !== 'pending') throw new JoinRequestAlreadyDecidedError();
        if (new Date(invitation.expires_at) < new Date()) throw new InvitationExpiredError();
        if (await TeamMember.findOne({ where: { user_id: userId } })) throw new AlreadyInTeamError();
        if (await teamService.isTeamFull(invitation.team_id)) {
            await invitation.update({ status: 'rejected' });
            throw new TeamFullError();
        }

        const tx = await Team.sequelize.transaction();
        try {
            await invitation.update({ status: 'accepted', decided_at: new Date() }, { transaction: tx });
            await TeamMember.create({ team_id: invitation.team_id, user_id: userId, role: 'member' }, { transaction: tx });
            await JoinRequest.update({ status: 'cancelled' }, { where: { requester_id: userId, status: 'pending' }, transaction: tx });
            await Invitation.update({ status: 'cancelled' }, {
                where: { target_user_id: userId, status: 'pending', id: { [Op.ne]: invitation.id } },
                transaction: tx,
            });

            const user = await User.findByPk(userId);
            await TeamActivity.create({
                team_id: invitation.team_id, actor_id: userId, type: 'MEMBER_JOINED',
                message: `${user.username} a rejoint l'équipe.`,
            }, { transaction: tx });
            await tx.commit();

            await safeNotify({ userId, type: 'INVITATION_ACCEPTED', title: 'Invitation acceptée', message: `Vous avez rejoint ${invitation.Team.name}.`, payload: { teamId: invitation.team_id } });
            await safeNotify({ userId: invitation.Team.captain_id, type: 'INVITATION_ACCEPTED', title: 'Invitation acceptée', message: `${user.username} a accepté.`, payload: { teamId: invitation.team_id, userId } });
            return { success: true };
        } catch (err) {
            await tx.rollback();
            throw err;
        }
    },

    async rejectInvitation({ userId, invitationId, reason }) {
        const invitation = await Invitation.findByPk(invitationId, { include: [{ model: Team, as: 'Team' }] });
        if (!invitation || invitation.status !== 'pending') throw new JoinRequestAlreadyDecidedError();

        await invitation.update({ status: 'rejected', decided_at: new Date() });
        const user = await User.findByPk(userId);
        await safeNotify({
            userId: invitation.inviter_id,
            type: 'INVITATION_REJECTED',
            title: 'Invitation refusée',
            message: `${user.username} a refusé.${reason ? ` Raison : ${reason}` : ''}`,
            payload: { teamId: invitation.team_id },
        });
        return { success: true };
    },

    async leaveTeam({ user }) {
        if (!user?.id) throw new NotTeamMemberError();
        const membership = await TeamMember.findOne({ where: { user_id: user.id } });
        if (!membership) throw new NotTeamMemberError();

        if (membership.role === 'captain') {
            const otherMembers = await TeamMember.count({ where: { team_id: membership.team_id, user_id: { [Op.ne]: user.id } } });
            if (otherMembers > 0) throw new CaptainCannotLeaveError();
            await teamService.dissolveTeam(membership.team_id);
            return { dissolved: true };
        }
        await membership.destroy();
        return { dissolved: false };
    },

    async getMyJoinRequests(userId) {
        const requests = await JoinRequest.findAll({
            where: { requester_id: userId },
            include: [{ model: Team, as: 'Team', attributes: ['id', 'name', 'logo_url'] }],
            order: [['created_at', 'DESC']],
        });
        return requests.filter(r => r.Team && !r.Team.dissolved_at).map(r => ({
            id: r.id,
            teamId: r.team_id,
            teamName: r.Team.name,
            status: r.status,
            createdAt: r.created_at,
            expiresAt: r.expires_at,
        }));
    },

    async getMyInvitations(userId) {
        const invitations = await Invitation.findAll({
            where: { target_user_id: userId },
            include: [
                { model: Team, as: 'Team', attributes: ['id', 'name'] },
                { model: User, as: 'inviter', attributes: ['username'] },
            ],
            order: [['created_at', 'DESC']],
        });
        return invitations.filter(i => i.Team && !i.Team.dissolved_at).map(i => ({
            id: i.id,
            teamId: i.team_id,
            teamName: i.Team.name,
            captainUsername: i.inviter?.username,
            message: i.message,
            status: i.status,
            createdAt: i.created_at,
        }));
    },

    async getTeamJoinRequests(userId) {
        const membership = await TeamMember.findOne({ where: { user_id: userId, role: 'captain' } });
        if (!membership) throw new NotTeamCaptainError();
        const requests = await JoinRequest.findAll({
            where: { team_id: membership.team_id, status: 'pending' },
            include: [{ model: User, as: 'requester', attributes: ['id', 'username', 'full_name', 'avatar_url'] }],
            order: [['created_at', 'ASC']],
        });
        return {
            teamId: membership.team_id,
            pendingCount: requests.length,
            requests: requests.map(r => ({
                id: r.id,
                requester: {
                    id: r.requester?.id,
                    username: r.requester?.username,
                    fullName: r.requester?.full_name,
                    avatarUrl: r.requester?.avatar_url,
                },
                message: r.message,
                status: r.status,
                createdAt: r.created_at,
            })),
        };
    },

    async bulkApproveJoinRequests({ captainUser, requestIds, captainConfirmPassword }) {
        const approved = [], failed = [];
        for (const requestId of requestIds) {
            try {
                await this.approveJoinRequest({ captainUser, requestId, captainConfirmPassword });
                approved.push(requestId);
            } catch (err) {
                failed.push({ requestId, reason: err.code || 'UNKNOWN_ERROR' });
            }
        }
        return { approved, failed };
    },

    async expireJoinRequestNow({ captainUser, requestId, captainConfirmPassword }) {
        const membership = await TeamMember.findOne({ where: { user_id: captainUser.id, role: 'captain' } });
        if (!membership) throw new NotTeamCaptainError();
        const captainHash = await teamService.getCaptainPassword(membership.team_id);
        if (!(await bcrypt.compare(captainConfirmPassword, captainHash))) throw new AuthInvalidCredentialsError();
        const request = await JoinRequest.findOne({ where: { id: requestId, team_id: membership.team_id } });
        if (!request || request.status !== 'pending') throw new JoinRequestAlreadyDecidedError();
        await request.update({ status: 'expired' });
        return { success: true };
    },
};

module.exports = membershipService;