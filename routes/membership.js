const express = require('express');
const router = express.Router();
const { body } = require('express-validator');

const { authenticate } = require('../middleware/authenticate');
const { requireTeamCaptain, requireTeamMember } = require('../middleware/authorize');
const { submitLimiter } = require('../middleware/rateLimiter');
const { validate } = require('../lib/validators');
const membershipService = require('../services/membershipService');

// Toutes les routes exigent une authentification
router.use(authenticate);

// =====================================================================
// POST /teams/join — Créer une demande (202 Accepted)
// =====================================================================
router.post(
    '/join',
    submitLimiter,
    validate([
        body('teamId').trim().notEmpty(),
        body('joinCode').optional(),
        body('message').optional().trim().isLength({ max: 500 }),
    ]),
    async (req, res, next) => {
        try {
            const result = await membershipService.requestJoin({
                user: req.user._user,
                teamId: req.body.teamId,
                joinCode: req.body.joinCode,
                message: req.body.message,
            });

            // 202 Accepted — workflow asynchrone
            res.status(202).json({
                success: true,
                message: 'Demande d\'adhésion envoyée. En attente de validation du Capitaine.',
                joinRequest: result.joinRequest,
                checks: result.checks,
                warnings: result.warnings,
            });
        } catch (err) { next(err); }
    }
);

// =====================================================================
// GET /teams/me/join-requests (capitaine)
// =====================================================================
router.get(
    '/me/join-requests',
    requireTeamCaptain,
    async (req, res, next) => {
        try {
            res.json(await membershipService.getTeamJoinRequests(req.user.id));
        } catch (err) { next(err); }
    }
);

// =====================================================================
// POST /teams/me/join-requests/:requestId/approve
// =====================================================================
router.post(
    '/me/join-requests/:requestId/approve',
    requireTeamCaptain,
    validate([
        body('captainConfirmPassword').notEmpty(),
    ]),
    async (req, res, next) => {
        try {
            const result = await membershipService.approveJoinRequest({
                captainUser: req.user._user,
                requestId: req.params.requestId,
                captainConfirmPassword: req.body.captainConfirmPassword,
            });

            res.json({
                success: true,
                message: `${result.joinRequest.requesterUsername || 'Le demandeur'} a rejoint l'équipe.`,
                joinRequest: result.joinRequest,
                team: result.team,
            });
        } catch (err) { next(err); }
    }
);

// =====================================================================
// POST /teams/me/join-requests/:requestId/reject
// =====================================================================
router.post(
    '/me/join-requests/:requestId/reject',
    requireTeamCaptain,
    validate([
        body('captainConfirmPassword').notEmpty(),
        body('reason').optional().trim(),
    ]),
    async (req, res, next) => {
        try {
            await membershipService.rejectJoinRequest({
                captainUser: req.user._user,
                requestId: req.params.requestId,
                captainConfirmPassword: req.body.captainConfirmPassword,
                reason: req.body.reason,
            });

            res.json({ success: true });
        } catch (err) { next(err); }
    }
);

// =====================================================================
// POST /teams/me/join-requests/bulk-approve
// =====================================================================
router.post(
    '/me/join-requests/bulk-approve',
    requireTeamCaptain,
    validate([
        body('requestIds').isArray({ min: 1 }),
        body('captainConfirmPassword').notEmpty(),
    ]),
    async (req, res, next) => {
        try {
            const result = await membershipService.bulkApproveJoinRequests({
                captainUser: req.user._user,
                requestIds: req.body.requestIds,
                captainConfirmPassword: req.body.captainConfirmPassword,
            });

            res.json({
                success: true,
                approved: result.approved,
                failed: result.failed,
            });
        } catch (err) { next(err); }
    }
);

// =====================================================================
// POST /teams/me/join-requests/:id/expire-now
// =====================================================================
router.post(
    '/me/join-requests/:id/expire-now',
    requireTeamCaptain,
    validate([
        body('captainConfirmPassword').notEmpty(),
    ]),
    async (req, res, next) => {
        try {
            await membershipService.expireJoinRequestNow({
                captainUser: req.user._user,
                requestId: req.params.id,
                captainConfirmPassword: req.body.captainConfirmPassword,
            });

            res.json({ success: true });
        } catch (err) { next(err); }
    }
);

// =====================================================================
// POST /teams/me/invitations — Envoyer une invitation
// =====================================================================
router.post(
    '/me/invitations',
    requireTeamCaptain,
    validate([
        body('targetUserId').trim().notEmpty(),
        body('message').optional().trim().isLength({ max: 500 }),
        body('captainConfirmPassword').notEmpty(),
    ]),
    async (req, res, next) => {
        try {
            const result = await membershipService.sendInvitation({
                captainUser: req.user._user,
                targetUserId: req.body.targetUserId,
                message: req.body.message,
                captainConfirmPassword: req.body.captainConfirmPassword,
            });

            const target = await require('../models').User.findByPk(req.body.targetUserId);

            res.status(201).json({
                success: true,
                message: `Invitation envoyée à ${target?.username || 'l\'utilisateur'}.`,
                invitation: result.invitation,
            });
        } catch (err) { next(err); }
    }
);

module.exports = router;