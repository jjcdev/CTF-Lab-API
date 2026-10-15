const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcrypt');
const { Op } = require('sequelize');

const { authenticate } = require('../middleware/authenticate');
const { validate, email, password } = require('../lib/validators');
const { body } = require('express-validator');
const { User, Team, TeamMember, Submission, RefreshToken } = require('../models');
const { getSequelize } = require('../config/database');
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
            cb(new Error('Type de fichier non autorisé pour l\'avatar'));
        }
    },
});

router.get('/me', authenticate, async (req, res, next) => {
    try {
        const user = req.user._user;
        const membership = req.user._membership;

        let teamInfo = null;
        if (membership) {
            const team = await Team.findByPk(membership.team_id);
            if (team) {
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

router.put(
    '/me',
    authenticate,
    avatarUpload.single('avatar'),
    validate([
        body('fullName').optional().trim().isLength({ min: 2, max: 100 }),
        body('email').optional().trim().isEmail().withMessage('Email invalide').normalizeEmail(),
    ]),
    async (req, res, next) => {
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

router.put(
    '/me/password',
    authenticate,
    validate([
        body('oldPassword').notEmpty().withMessage('L\'ancien mot de passe est requis'),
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
    }
);

router.delete(
    '/me',
    authenticate,
    validate([
        body('password').notEmpty().withMessage('Le mot de passe est requis'),
        body('confirmUsername').trim().notEmpty().withMessage('La confirmation du username est requise'),
    ]),
    async (req, res, next) => {
        try {
            const user = req.user._user;
            const { password, confirmUsername } = req.body;

            if (confirmUsername !== user.username) throw new AuthInvalidCredentialsError();

            const valid = await bcrypt.compare(password, user.password_hash);
            if (!valid) throw new AuthInvalidCredentialsError();

            const captainTeam = await Team.findOne({ where: { captain_id: user.id } });
            if (captainTeam) throw new CaptainCannotLeaveError();

            await TeamMember.destroy({ where: { user_id: user.id } });
            await RefreshToken.update(
                { revoked: true, revoked_at: new Date() },
                { where: { user_id: user.id } }
            );

            await user.destroy();
            logger.security(`Compte supprimé: ${user.username}`, { userId: user.id });

            res.json({ success: true, message: 'Compte supprimé définitivement.' });
        } catch (err) {
            next(err);
        }
    }
);

router.get('/me/submissions', authenticate, async (req, res, next) => {
    try {
        const submissions = await Submission.findAll({
            where: { user_id: req.user.id },
            include: [{ model: require('../models').Challenge, as: 'challenge', attributes: ['id', 'title'] }],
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

module.exports = router;