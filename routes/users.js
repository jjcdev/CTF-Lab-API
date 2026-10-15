const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcrypt');
const { Op } = require('sequelize');

const { authenticate } = require('../middleware/authenticate');
const { validate, username, email, password } = require('../lib/validators');
const { body,query } = require('express-validator');
const models = require('../models');
const config = require('../config');
const logger = require('../lib/logger');
const authService = require('../services/authService');
const constants = require('../lib/constants');
const {
    AuthInvalidCredentialsError,
    AuthWeakPasswordError,
    EmailTakenError,
    CaptainCannotLeaveError,
} = require('../lib/errors');
const userAdminService = require('../../services/userAdminService');

router.get('/',
    validate([
        query('search').optional(),
        query('role').optional().isIn(['user', 'admin']),
        query('page').optional().isInt({ min: 1 }).toInt(),
        query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
    ]),
    async (req, res, next) => {
        try {
            res.json(await userAdminService.listUsers({
                search: req.query.search,
                role: req.query.role,
                page: parseInt(req.query.page) || 1,
                limit: parseInt(req.query.limit) || 50,
            }));
        } catch (err) { next(err); }
    }
);

router.post(
    '/:id/ban',
    validate([
        body('reason').trim().notEmpty(),
    ]),
    async (req, res, next) => {
        try {
            const result = await userAdminService.banUser(req.params.id, req.body.reason, req.user.id);
            res.json({ success: true, user: result });
        } catch (err) { next(err); }
    }
);

router.post('/:id/unban', async (req, res, next) => {
    try {
        const result = await userAdminService.unbanUser(req.params.id, req.user.id);
        res.json({ success: true, user: result });
    } catch (err) { next(err); }
});

router.post(
    '/:id/reset-password',
    validate([
        body('newPassword').notEmpty(),
        body('forceChangeOnLogin').optional().isBoolean(),
    ]),
    async (req, res, next) => {
        try {
            await userAdminService.resetPassword(
                req.params.id,
                req.body.newPassword,
                req.body.forceChangeOnLogin !== false,
                req.user.id
            );
            res.json({ success: true, message: 'Mot de passe réinitialisé.' });
        } catch (err) { next(err); }
    }
);

router.post('/:id/force-logout', async (req, res, next) => {
    try {
        const result = await userAdminService.forceLogout(req.params.id, req.user.id);
        res.json({ success: true, ...result });
    } catch (err) { next(err); }
});


// ============================================
// MULTER (avatars)
// ============================================
const avatarStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        const dir = config.uploads.avatarsDir;
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        cb(null, dir);
    },
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        cb(null, `${req.user.id}${ext}`);
    },
});

const avatarUpload = multer({
    storage: avatarStorage,
    limits: { fileSize: constants.UPLOAD_LIMITS.avatar },
    fileFilter: (req, file, cb) => {
        if (constants.ALLOWED_MIME_TYPES.avatar.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Type de fichier non autorisé'));
        }
    },
});

// ============================================
// GET /api/v1/users/me
// ============================================
router.get('/me', authenticate, async (req, res, next) => {
    try {
        const user = req.user._user;
        const membership = req.user._membership;

        let teamInfo = null;
        if (membership) {
            const team = await models.Team.findByPk(membership.team_id);
            if (team) {
                teamInfo = {
                    id: team.id,
                    name: team.name,
                    logoUrl: team.logo_url,
                    isCaptain: membership.role === 'captain',
                };
            }
        }

        const submissions = await models.Submission.findAll({
            where: { user_id: user.id, is_correct: true },
            attributes: ['challenge_id', 'points_earned'],
        });

        const totalPoints = submissions.reduce((sum, s) => sum + s.points_earned, 0);
        const solvedCount = new Set(submissions.map(s => s.challenge_id)).size;

        // Calcul du rang
        const sequelize = require('../config/database').getSequelize();
        const [rankResults] = await sequelize.query(`
            SELECT team_id, RANK() OVER (ORDER BY total_points DESC) as rank
            FROM (
                SELECT 
                    t.id as team_id,
                    COALESCE(SUM(s.points_earned), 0) as total_points
                FROM teams t
                LEFT JOIN submissions s ON t.id = s.team_id AND s.is_correct = 1
                WHERE t.dissolved_at IS NULL
                GROUP BY t.id
            )
        `);

        let rank = null;
        if (membership) {
            const myRank = rankResults.find(r => r.team_id === membership.team_id);
            rank = myRank?.rank || null;
        }

        res.json({
            id: user.id,
            username: user.username,
            fullName: user.full_name,
            email: user.email,
            avatarUrl: user.avatar_url,
            role: user.role,
            mustChangePassword: user.must_change_password,
            team: teamInfo,
            stats: { totalPoints, solvedCount, rank },
        });
    } catch (err) {
        next(err);
    }
});

// ============================================
// PUT /api/v1/users/me (multipart)
// ============================================
router.put(
    '/me',
    authenticate,
    avatarUpload.single('avatar'),
    validate([
        body('fullName')
            .optional()
            .trim()
            .isLength({ min: 2, max: 100 }),
        body('email')
            .optional()
            .trim()
            .isEmail().withMessage('Email invalide')
            .normalizeEmail(),
    ]),
    async (req, res, next) => {
        try {
            const user = req.user._user;
            const updates = {};

            if (req.body.fullName) updates.full_name = req.body.fullName;
            if (req.body.email) {
                const existing = await models.User.findOne({ where: { email: req.body.email } });
                if (existing && existing.id !== user.id) throw new EmailTakenError();
                updates.email = req.body.email;
            }
            if (req.file) {
                updates.avatar_url = `/uploads/avatars/${req.file.filename}`;
            }

            await user.update(updates);

            res.json({
                success: true,
                message: 'Profil mis à jour.',
                user: {
                    id: user.id,
                    fullName: user.full_name,
                    email: user.email,
                    avatarUrl: user.avatar_url,
                },
            });
        } catch (err) {
            next(err);
        }
    }
);

// ============================================
// PUT /api/v1/users/me/password
// ============================================
router.put(
    '/me/password',
    authenticate,
    validate([
        body('oldPassword').notEmpty(),
        ...password('newPassword'),
    ]),
    async (req, res, next) => {
        try {
            const user = req.user._user;
            const { oldPassword, newPassword } = req.body;

            const valid = await bcrypt.compare(oldPassword, user.password_hash);
            if (!valid) throw new AuthInvalidCredentialsError();

            const pwdErrors = authService.validatePasswordStrength(newPassword);
            if (pwdErrors.length > 0) throw new AuthWeakPasswordError(pwdErrors);

            const newHash = await bcrypt.hash(newPassword, config.security.bcryptRounds);
            await user.update({
                password_hash: newHash,
                must_change_password: false,
            });

            await models.RefreshToken.update(
                { revoked: true, revoked_at: new Date() },
                { where: { user_id: user.id, revoked: false } }
            );

            logger.security(`Mot de passe changé: ${user.username}`, { userId: user.id });

            res.json({
                success: true,
                message: 'Mot de passe modifié. Reconnectez-vous.',
            });
        } catch (err) {
            next(err);
        }
    }
);

// ============================================
// DELETE /api/v1/users/me
// ============================================
router.delete(
    '/me',
    authenticate,
    validate([
        body('password').notEmpty(),
        body('confirmUsername').trim().notEmpty(),
    ]),
    async (req, res, next) => {
        try {
            const user = req.user._user;
            const { password, confirmUsername } = req.body;

            if (confirmUsername !== user.username) throw new AuthInvalidCredentialsError();

            const valid = await bcrypt.compare(password, user.password_hash);
            if (!valid) throw new AuthInvalidCredentialsError();

            const captainTeam = await models.Team.findOne({ where: { captain_id: user.id } });
            if (captainTeam) throw new CaptainCannotLeaveError();

            await models.TeamMember.destroy({ where: { user_id: user.id } });
            await models.RefreshToken.update(
                { revoked: true, revoked_at: new Date() },
                { where: { user_id: user.id } }
            );

            await user.destroy();

            logger.security(`Compte supprimé: ${user.username}`, { userId: user.id });

            res.json({
                success: true,
                message: 'Compte supprimé définitivement.',
            });
        } catch (err) {
            next(err);
        }
    }
);

// ============================================
// GET /api/v1/users/me/submissions
// ============================================
router.get('/me/submissions', authenticate, async (req, res, next) => {
    try {
        const submissions = await models.Submission.findAll({
            where: { user_id: req.user.id },
            include: [{
                model: models.Challenge,
                as: 'challenge',
                attributes: ['id', 'title'],
            }],
            order: [['created_at', 'DESC']],
        });

        const result = submissions.map(s => ({
            id: s.id,
            challengeId: s.challenge_id,
            challengeTitle: s.challenge?.title,
            submittedAt: s.created_at,
            isCorrect: s.is_correct,
            pointsEarned: s.points_earned,
            isFirstBlood: s.is_first_blood,
        }));

        res.json(result);
    } catch (err) {
        next(err);
    }
});

// ============================================
// GET /api/v1/users/me/notifications
// ============================================
router.get('/me/notifications', authenticate, async (req, res, next) => {
    try {
        const notifications = await models.Notification.findAll({
            where: { user_id: req.user.id },
            order: [['created_at', 'DESC']],
            limit: 100,
        });

        const result = notifications.map(n => ({
            id: n.id,
            type: n.type,
            title: n.title,
            message: n.message,
            payload: n.payload_json,
            severity: n.severity,
            isRead: n.is_read,
            createdAt: n.created_at,
        }));

        res.json(result);
    } catch (err) {
        next(err);
    }
});

// ============================================
// POST /api/v1/users/me/notifications/:id/read
// ============================================
router.post('/me/notifications/:id/read', authenticate, async (req, res, next) => {
    try {
        const notification = await models.Notification.findOne({
            where: {
                id: req.params.id,
                user_id: req.user.id,
            },
        });

        if (!notification) {
            return res.status(404).json({
                success: false,
                error: { code: 'NOT_FOUND', message: 'Notification introuvable.' },
            });
        }

        if (!notification.is_read) {
            await notification.update({
                is_read: true,
                read_at: new Date(),
            });
        }

        res.json({ success: true });
    } catch (err) {
        next(err);
    }
});

// ============================================
// POST /api/v1/users/me/notifications/read-all
// ============================================
router.post('/me/notifications/read-all', authenticate, async (req, res, next) => {
    try {
        const [markedCount] = await models.Notification.update(
            { is_read: true, read_at: new Date() },
            {
                where: {
                    user_id: req.user.id,
                    is_read: false,
                },
            }
        );

        res.json({
            success: true,
            markedCount,
        });
    } catch (err) {
        next(err);
    }
});
// ============================================
// GET /api/v1/users/me/join-requests
// ============================================
router.get('/me/join-requests', authenticate, async (req, res, next) => {
    try {
        const membershipService = require('../services/membershipService');
        res.json(await membershipService.getMyJoinRequests(req.user.id));
    } catch (err) { next(err); }
});

// ============================================
// DELETE /api/v1/users/me/join-requests/:requestId
// ============================================
router.delete('/me/join-requests/:requestId', authenticate, async (req, res, next) => {
    try {
        const membershipService = require('../services/membershipService');
        const result = await membershipService.cancelMyJoinRequest({
            userId: req.user.id,
            requestId: req.params.requestId,
        });

        res.json({
            success: true,
            message: 'Demande annulée.',
            joinRequest: result,
        });
    } catch (err) { next(err); }
});

// ============================================
// GET /api/v1/users/me/invitations
// ============================================
router.get('/me/invitations', authenticate, async (req, res, next) => {
    try {
        const membershipService = require('../services/membershipService');
        res.json(await membershipService.getMyInvitations(req.user.id));
    } catch (err) { next(err); }
});

// ============================================
// POST /api/v1/users/me/invitations/:invitationId/accept
// ============================================
router.post(
    '/me/invitations/:invitationId/accept',
    authenticate,
    validate([
        body('confirm').isBoolean().equals('true').withMessage('Confirmation requise'),
    ]),
    async (req, res, next) => {
        try {
            const membershipService = require('../services/membershipService');
            await membershipService.acceptInvitation({
                userId: req.user.id,
                invitationId: req.params.invitationId,
            });

            res.json({ success: true });
        } catch (err) { next(err); }
    }
);

// ============================================
// POST /api/v1/users/me/invitations/:invitationId/reject
// ============================================
router.post(
    '/me/invitations/:invitationId/reject',
    authenticate,
    validate([
        body('reason').optional().trim(),
    ]),
    async (req, res, next) => {
        try {
            const membershipService = require('../services/membershipService');
            await membershipService.rejectInvitation({
                userId: req.user.id,
                invitationId: req.params.invitationId,
                reason: req.body.reason,
            });

            res.json({ success: true });
        } catch (err) { next(err); }
    }
);
module.exports = router;