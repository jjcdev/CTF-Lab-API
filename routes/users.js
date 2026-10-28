const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcrypt');
const { body, query } = require('express-validator');

const { authenticate } = require('../middleware/authenticate');
const { validate, password } = require('../lib/validators');
const { User, Team, TeamMember, Submission, RefreshToken, Challenge } = require('../models');
const { getSequelize } = require('../config/database');
const config = require('../config');
const logger = require('../lib/logger');
const authService = require('../services/authService');
const membershipService = require('../services/membershipService');
const notificationService = require('../services/notificationService');
const constants = require('../lib/constants');

const {
    AuthInvalidCredentialsError,
    AuthWeakPasswordError,
    EmailTakenError,
    CaptainCannotLeaveError,
    NotFoundError,
} = require('../lib/errors');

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
        if (constants.ALLOWED_MIME_TYPES.avatar.includes(file.mimetype)) cb(null, true);
        else cb(new Error('Type de fichier non autorisé pour l\'avatar'));
    },
});

router.use(authenticate);

router.get('/me', async (req, res, next) => {
    try {
        const user = req.user._user;
        const membership = req.user._membership;

        let teamInfo = null;
        if (membership) {
            const team = await Team.findByPk(membership.team_id);
            if (team && !team.dissolved_at) {
                teamInfo = {
                    id: team.id,
                    name: team.name,
                    logoUrl: team.logo_url,
                    isCaptain: membership.role === 'captain',
                };
            }
        }

        const submissions = await Submission.findAll({
            where: { user_id: user.id, is_correct: true },
            attributes: ['challenge_id', 'points_earned'],
        });

        const totalPoints = submissions.reduce((sum, s) => sum + s.points_earned, 0);
        const solvedCount = new Set(submissions.map(s => s.challenge_id)).size;

        let rank = null;
        if (membership) {
            const [rankResults] = await getSequelize().query(`
                SELECT team_id, RANK() OVER (ORDER BY total_points DESC) as rank
                FROM (
                    SELECT t.id as team_id, COALESCE(SUM(s.points_earned), 0) as total_points
                    FROM teams t
                    LEFT JOIN submissions s ON t.id = s.team_id AND s.is_correct = 1
                    WHERE t.dissolved_at IS NULL
                    GROUP BY t.id
                )
            `);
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

router.put('/me', avatarUpload.single('avatar'), validate([
    body('fullName').optional().trim().isLength({ min: 2, max: 100 }),
    body('email').optional().trim().isEmail().withMessage('Email invalide').normalizeEmail(),
]), async (req, res, next) => {
    try {
        const user = req.user._user;
        const updates = {};

        if (req.body.fullName) updates.full_name = req.body.fullName;
        if (req.body.email) {
            const existing = await User.findOne({ where: { email: req.body.email } });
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
            user: { id: user.id, fullName: user.full_name, email: user.email, avatarUrl: user.avatar_url },
        });
    } catch (err) {
        next(err);
    }
});

router.put('/me/password', validate([
    body('oldPassword').notEmpty().withMessage('L\'ancien mot de passe est requis'),
    ...password('newPassword'),
]), async (req, res, next) => {
    try {
        const user = req.user._user;
        const { oldPassword, newPassword } = req.body;

        const valid = await bcrypt.compare(oldPassword, user.password_hash);
        if (!valid) throw new AuthInvalidCredentialsError();

        const pwdErrors = authService.validatePasswordStrength(newPassword);
        if (pwdErrors.length > 0) throw new AuthWeakPasswordError(pwdErrors);

        const newHash = await bcrypt.hash(newPassword, config.security.bcryptRounds);
        await user.update({ password_hash: newHash, must_change_password: false });

        await RefreshToken.update(
            { revoked: true, revoked_at: new Date() },
            { where: { user_id: user.id, revoked: false } }
        );

        logger.security(`Mot de passe changé: ${user.username}`, { userId: user.id });
        res.json({ success: true, message: 'Mot de passe modifié. Reconnectez-vous.' });
    } catch (err) {
        next(err);
    }
});

router.delete('/me', validate([
    body('password').notEmpty().withMessage('Le mot de passe est requis'),
    body('confirmUsername').trim().notEmpty().withMessage('La confirmation du username est requise'),
]), async (req, res, next) => {
    try {
        const user = req.user._user;
        const { password, confirmUsername } = req.body;

        if (confirmUsername !== user.username) throw new AuthInvalidCredentialsError();
        const valid = await bcrypt.compare(password, user.password_hash);
        if (!valid) throw new AuthInvalidCredentialsError();

        const captainTeam = await Team.findOne({ where: { captain_id: user.id, dissolved_at: null } });
        if (captainTeam) throw new CaptainCannotLeaveError();

        await TeamMember.destroy({ where: { user_id: user.id } });
        await RefreshToken.update({ revoked: true, revoked_at: new Date() }, { where: { user_id: user.id, revoked: false } });

        await user.destroy();
        logger.security(`Compte supprimé: ${user.username}`, { userId: user.id });

        res.json({ success: true, message: 'Compte supprimé définitivement.' });
    } catch (err) {
        next(err);
    }
});

router.get('/me/submissions', async (req, res, next) => {
    try {
        const submissions = await Submission.findAll({
            where: { user_id: req.user.id },
            include: [{ model: Challenge, as: 'challenge', attributes: ['id', 'title'] }],
            order: [['created_at', 'DESC']],
        });

        res.json(submissions.map(s => ({
            id: s.id,
            challengeId: s.challenge_id,
            challengeTitle: s.challenge?.title,
            submittedAt: s.created_at,
            isCorrect: s.is_correct,
            pointsEarned: s.points_earned,
            isFirstBlood: s.is_first_blood,
        })));
    } catch (err) {
        next(err);
    }
});

router.get('/me/notifications', validate([
    query('page').optional().isInt({ min: 1 }).toInt(),
    query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
    query('isRead').optional().isBoolean().toBoolean(),
]), async (req, res, next) => {
    try {
        const result = await notificationService.getForUser(req.user.id, {
            page: req.query.page || 1,
            limit: req.query.limit || 50,
            isRead: req.query.isRead,
        });
        res.json(result);
    } catch (err) {
        next(err);
    }
});

router.post('/me/notifications/:id/read', async (req, res, next) => {
    try {
        const notification = await notificationService.markAsRead(req.user.id, req.params.id);
        if (!notification) throw new NotFoundError('Notification');
        res.json({ success: true });
    } catch (err) {
        next(err);
    }
});

router.post('/me/notifications/read-all', async (req, res, next) => {
    try {
        const result = await notificationService.markAllAsRead(req.user.id);
        res.json({ success: true, updated: result.updated });
    } catch (err) {
        next(err);
    }
});

router.get('/me/invitations', async (req, res, next) => {
    try {
        res.json(await membershipService.getMyInvitations(req.user.id));
    } catch (err) {
        next(err);
    }
});

router.post('/me/invitations/:invitationId/accept', validate([
    body('confirm').isBoolean().equals('true').withMessage('Confirmation requise'),
]), async (req, res, next) => {
    try {
        await membershipService.acceptInvitation({ userId: req.user.id, invitationId: req.params.invitationId });
        res.json({ success: true });
    } catch (err) {
        next(err);
    }
});

router.post('/me/invitations/:invitationId/reject', validate([
    body('reason').optional().trim(),
]), async (req, res, next) => {
    try {
        await membershipService.rejectInvitation({
            userId: req.user.id,
            invitationId: req.params.invitationId,
            reason: req.body.reason,
        });
        res.json({ success: true });
    } catch (err) {
        next(err);
    }
});

router.get('/me/join-requests', async (req, res, next) => {
    try {
        res.json(await membershipService.getMyJoinRequests(req.user.id));
    } catch (err) {
        next(err);
    }
});

router.delete('/me/join-requests/:requestId', async (req, res, next) => {
    try {
        await membershipService.cancelMyJoinRequest({ userId: req.user.id, requestId: req.params.requestId });
        res.json({ success: true, message: 'Demande annulée.' });
    } catch (err) {
        next(err);
    }
});

module.exports = router;