const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const bcrypt = require('bcrypt');

const { authenticate } = require('../middleware/authenticate');
const { validate, username, email, password } = require('../lib/validators');
const { body } = require('express-validator');
const models = require('../models');
const config = require('../config');
const logger = require('../lib/logger');
const {
    AuthInvalidCredentialsError,
    AuthWeakPasswordError,
    NotFoundError,
} = require('../lib/errors');
const authService = require('../services/authService');
const constants = require('../lib/constants');

// ============================================
// CONFIGURATION MULTER (avatars)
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
            cb(new Error('Type de fichier non autorisé pour l\'avatar'));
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

        // Récupérer l'équipe complète si membre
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

        // Statistiques de l'utilisateur
        const submissions = await models.Submission.findAll({
            where: {
                user_id: user.id,
                is_correct: true,
            },
            attributes: ['challenge_id', 'points_earned'],
        });

        const totalPoints = submissions.reduce((sum, s) => sum + s.points_earned, 0);
        const solvedCount = new Set(submissions.map(s => s.challenge_id)).size;

        // Calcul du rang (via la vue scoreboard)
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
            stats: {
                totalPoints,
                solvedCount,
                rank,
            },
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
            .isLength({ min: 2, max: 100 }).withMessage('Le nom complet doit faire entre 2 et 100 caractères'),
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
                // Vérifier unicité email
                const existing = await models.User.findOne({
                    where: { email: req.body.email },
                });
                if (existing && existing.id !== user.id) {
                    const { EmailTakenError } = require('../lib/errors');
                    throw new EmailTakenError();
                }
                updates.email = req.body.email;
            }

            // Avatar uploadé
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
        body('oldPassword').notEmpty().withMessage('L\'ancien mot de passe est requis'),
        ...password('newPassword'),
    ]),
    async (req, res, next) => {
        try {
            const user = req.user._user;
            const { oldPassword, newPassword } = req.body;

            // Vérifier ancien mot de passe
            const valid = await bcrypt.compare(oldPassword, user.password_hash);
            if (!valid) {
                throw new AuthInvalidCredentialsError();
            }

            // Valider nouveau mot de passe
            const pwdErrors = authService.validatePasswordStrength(newPassword);
            if (pwdErrors.length > 0) {
                throw new AuthWeakPasswordError(pwdErrors);
            }

            // Hacher et mettre à jour
            const newHash = await bcrypt.hash(newPassword, config.security.bcryptRounds);
            await user.update({
                password_hash: newHash,
                must_change_password: false,
            });

            // Révoquer tous les refresh tokens (force reconnexion)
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
        body('password').notEmpty().withMessage('Le mot de passe est requis'),
        body('confirmUsername')
            .trim()
            .notEmpty().withMessage('La confirmation du username est requise'),
    ]),
    async (req, res, next) => {
        try {
            const user = req.user._user;
            const { password, confirmUsername } = req.body;

            // Vérification double confirmation
            if (confirmUsername !== user.username) {
                throw new AuthInvalidCredentialsError();
            }

            const valid = await bcrypt.compare(password, user.password_hash);
            if (!valid) {
                throw new AuthInvalidCredentialsError();
            }

            // Si capitaine, empêcher la suppression (doit transférer d'abord)
            const captainTeam = await models.Team.findOne({
                where: { captain_id: user.id },
            });
            if (captainTeam) {
                const { CaptainCannotLeaveError } = require('../lib/errors');
                throw new CaptainCannotLeaveError();
            }

            // Supprimer les memberships
            await models.TeamMember.destroy({ where: { user_id: user.id } });

            // Révoquer tous les refresh tokens
            await models.RefreshToken.update(
                { revoked: true, revoked_at: new Date() },
                { where: { user_id: user.id } }
            );

            // Supprimer l'utilisateur (cascade supprimera notifications, etc.)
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

module.exports = router;