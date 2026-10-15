const express = require('express');
const router = express.Router();
const { body } = require('express-validator');

const authService = require('../services/authService');
const { loginLimiter, registerLimiter } = require('../middleware/rateLimiter');
const { validate, username, email, password } = require('../lib/validators');
const { User, Team } = require('../models');

router.post(
    '/register',
    registerLimiter,
    validate([
        username('username'),
        body('fullName').trim().notEmpty().withMessage('Le nom complet est requis').isLength({ min: 2, max: 100 }).withMessage('Le nom complet doit faire entre 2 et 100 caractères'),
        email('email'),
        ...password('password'),
    ]),
    async (req, res, next) => {
        try {
            const { username, fullName, email, password } = req.body;
            const result = await authService.register({
                username, fullName, email, password,
                ip: req.ip, userAgent: req.get('user-agent'),
            });

            res.status(201).json({
                success: true,
                message: 'Compte créé avec succès.',
                token: result.accessToken,
                refreshToken: result.refreshToken,
                expiresIn: result.expiresIn,
                user: result.user,
            });
        } catch (err) {
            next(err);
        }
    }
);

router.post(
    '/login',
    loginLimiter,
    validate([
        body('username').trim().notEmpty().withMessage('Le nom d\'utilisateur est requis'),
        body('password').notEmpty().withMessage('Le mot de passe est requis'),
    ]),
    async (req, res, next) => {
        try {
            const { username, password } = req.body;
            const result = await authService.login({
                username, password, ip: req.ip, userAgent: req.get('user-agent'),
            });

            if (result.user.team) {
                const team = await Team.findByPk(result.user.team.id);
                if (team) {
                    result.user.team.name = team.name;
                    result.user.team.logoUrl = team.logo_url;
                }
            }

            res.json({
                success: true,
                token: result.accessToken,
                refreshToken: result.refreshToken,
                expiresIn: result.expiresIn,
                user: result.user,
            });
        } catch (err) {
            next(err);
        }
    }
);

router.post(
    '/refresh',
    validate([
        body('refreshToken').trim().notEmpty().withMessage('Le refresh token est requis'),
    ]),
    async (req, res, next) => {
        try {
            const { refreshToken } = req.body;
            const result = await authService.refresh({
                refreshTokenRaw: refreshToken, ip: req.ip, userAgent: req.get('user-agent'),
            });

            res.json({
                success: true,
                token: result.accessToken,
                refreshToken: result.refreshToken,
                expiresIn: result.expiresIn,
            });
        } catch (err) {
            next(err);
        }
    }
);

router.post(
    '/logout',
    validate([
        body('refreshToken').trim().notEmpty().withMessage('Le refresh token est requis'),
    ]),
    async (req, res, next) => {
        try {
            const { refreshToken } = req.body;
            await authService.logout({ refreshTokenRaw: refreshToken });
            res.json({ success: true, message: 'Session terminée.' });
        } catch (err) {
            next(err);
        }
    }
);

module.exports = router;