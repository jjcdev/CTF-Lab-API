const express = require('express');
const router = express.Router();
const { body, query } = require('express-validator');

const { validate } = require('../../lib/validators');
const userAdminService = require('../../services/userAdminService');

router.get('/', validate([
    query('search').optional().trim(),
    query('role').optional().isIn(['user', 'admin']),
    query('page').optional().isInt({ min: 1 }).toInt(),
    query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
]), async (req, res, next) => {
    try {
        res.json(await userAdminService.listUsers({
            search: req.query.search,
            role: req.query.role,
            page: parseInt(req.query.page) || 1,
            limit: parseInt(req.query.limit) || 50,
        }));
    } catch (err) {
        next(err);
    }
});

router.post('/:id/ban', validate([
    body('reason').trim().notEmpty(),
]), async (req, res, next) => {
    try {
        const result = await userAdminService.banUser(req.params.id, req.body.reason, req.user.id);
        res.json({ success: true, user: result });
    } catch (err) {
        next(err);
    }
});

router.post('/:id/unban', async (req, res, next) => {
    try {
        const result = await userAdminService.unbanUser(req.params.id, req.user.id);
        res.json({ success: true, user: result });
    } catch (err) {
        next(err);
    }
});

router.post('/:id/reset-password', validate([
    body('newPassword').notEmpty(),
    body('forceChangeOnLogin').optional().isBoolean(),
]), async (req, res, next) => {
    try {
        await userAdminService.resetPassword(
            req.params.id,
            req.body.newPassword,
            req.body.forceChangeOnLogin !== false,
            req.user.id
        );
        res.json({ success: true, message: 'Mot de passe réinitialisé.' });
    } catch (err) {
        next(err);
    }
});

router.post('/:id/force-logout', async (req, res, next) => {
    try {
        const result = await userAdminService.forceLogout(req.params.id, req.user.id);
        res.json({ success: true, ...result });
    } catch (err) {
        next(err);
    }
});

router.get('/search/by-username/:username', async (req, res, next) => {
    try {
        const user = await models.User.findOne({
            where: { username: req.params.username },
            attributes: ['id', 'username', 'full_name'],
        });
        if (!user) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Utilisateur introuvable' } });
        res.json({ id: user.id, username: user.username, fullName: user.full_name });
    } catch (err) {
        next(err);
    }
});

module.exports = router;