const express = require('express');
const router = express.Router();
const { body } = require('express-validator');

const authService = require('../services/authService');
const { loginLimiter, registerLimiter } = require('../middleware/rateLimiter');
const { validate, username, email, password } = require('../lib/validators');
const models = require('../models');

router.post('/register', registerLimiter, validate([
    username('username'),
    body('fullName').trim().notEmpty().withMessage('Le nom complet est requis').isLength({ min: 2, max: 100 }),
    email('email'),
    ...password('password'),
]), async (req, res, next) => {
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
});

router.post('/login', loginLimiter, validate([
    body('username').trim().notEmpty(),
    body('password').notEmpty(),
]), async (req, res, next) => {
    try {
        const { username, password } = req.body;
        const result = await authService.login({
            username, password, ip: req.ip, userAgent: req.get('user-agent'),
        });

        if (result.user.team) {
            const team = await models.Team.findByPk(result.user.team.id);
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
});

router.post('/refresh', validate([
    body('refreshToken').trim().notEmpty(),
]), async (req, res, next) => {
    try {
        const result = await authService.refresh({
            refreshTokenRaw: req.body.refreshToken,
            ip: req.ip,
            userAgent: req.get('user-agent'),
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
});

router.post('/logout', validate([
    body('refreshToken').trim().notEmpty(),
]), async (req, res, next) => {
    try {
        await authService.logout({ refreshTokenRaw: req.body.refreshToken });
        res.json({ success: true, message: 'Session terminée.' });
    } catch (err) {
        next(err);
    }
});

module.exports = router;