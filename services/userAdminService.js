const bcrypt = require('bcrypt');
const { Op } = require('sequelize');

const models = require('../models');
const config = require('../config');
const logger = require('../lib/logger');
const authService = require('./authService');

const { NotFoundError, AuthWeakPasswordError } = require('../lib/errors');

async function listUsers({ search, role, page = 1, limit = 50 }) {
    const where = {};

    if (search) {
        where[Op.or] = [
            { username: { [Op.like]: `%${search}%` } },
            { full_name: { [Op.like]: `%${search}%` } },
            { email: { [Op.like]: `%${search}%` } },
        ];
    }
    if (role) where.role = role;

    const { count, rows } = await models.User.findAndCountAll({
        where,
        attributes: { exclude: ['password_hash'] },
        include: [{
            model: models.Team,
            as: 'teams',
            through: { attributes: ['role'] },
            attributes: ['id', 'name'],
        }],
        order: [['created_at', 'DESC']],
        limit,
        offset: (page - 1) * limit,
        distinct: true,
    });

    return {
        total: count,
        page,
        limit,
        users: rows.map(u => ({
            id: u.id,
            username: u.username,
            fullName: u.full_name,
            email: u.email,
            role: u.role,
            teamId: u.teams?.[0]?.id || null,
            teamName: u.teams?.[0]?.name || null,
            teamRole: u.teams?.[0]?.TeamMember?.role || null,
            createdAt: u.created_at,
            lastLogin: u.last_login_at,
            isBanned: u.is_banned,
        })),
    };
}

async function banUser(userId, reason, adminUserId) {
    const user = await models.User.findByPk(userId);
    if (!user) throw new NotFoundError('Utilisateur');

    await user.update({ is_banned: true, ban_reason: reason, banned_at: new Date() });

    await models.RefreshToken.update(
        { revoked: true, revoked_at: new Date() },
        { where: { user_id: userId, revoked: false } }
    );

    await models.SecurityLog.create({
        type: 'USER_BANNED',
        severity: 'high',
        user_id: userId,
        message: `Utilisateur ${user.username} banni par l'administrateur`,
        metadata_json: { reason, adminUserId },
    });

    logger.security(`Utilisateur banni: ${user.username}`, { userId, reason, adminUserId });
    return { id: user.id, username: user.username, isBanned: true };
}

async function unbanUser(userId, adminUserId) {
    const user = await models.User.findByPk(userId);
    if (!user) throw new NotFoundError('Utilisateur');

    await user.update({ is_banned: false, ban_reason: null, banned_at: null });

    await models.SecurityLog.create({
        type: 'USER_UNBANNED',
        severity: 'medium',
        user_id: userId,
        message: `Utilisateur ${user.username} débanni par l'administrateur`,
        metadata_json: { adminUserId },
    });

    logger.security(`Utilisateur débanni: ${user.username}`, { userId, adminUserId });
    return { id: user.id, username: user.username, isBanned: false };
}

async function resetPassword(userId, newPassword, forceChangeOnLogin, adminUserId) {
    const user = await models.User.findByPk(userId);
    if (!user) throw new NotFoundError('Utilisateur');

    const pwdErrors = authService.validatePasswordStrength(newPassword);
    if (pwdErrors.length > 0) throw new AuthWeakPasswordError(pwdErrors);

    const hash = await bcrypt.hash(newPassword, config.security.bcryptRounds);
    await user.update({ password_hash: hash, must_change_password: forceChangeOnLogin });

    await models.RefreshToken.update(
        { revoked: true, revoked_at: new Date() },
        { where: { user_id: userId, revoked: false } }
    );

    await models.SecurityLog.create({
        type: 'PASSWORD_RESET_BY_ADMIN',
        severity: 'high',
        user_id: userId,
        message: `Mot de passe de ${user.username} réinitialisé par l'administrateur`,
        metadata_json: { adminUserId, forceChangeOnLogin },
    });

    logger.security(`Mot de passe réinitialisé: ${user.username}`, { userId, adminUserId });
    return { success: true };
}

async function forceLogout(userId, adminUserId) {
    const user = await models.User.findByPk(userId);
    if (!user) throw new NotFoundError('Utilisateur');

    const [revokedCount] = await models.RefreshToken.update(
        { revoked: true, revoked_at: new Date() },
        { where: { user_id: userId, revoked: false } }
    );

    await models.SecurityLog.create({
        type: 'FORCE_LOGOUT',
        severity: 'medium',
        user_id: userId,
        message: `Déconnexion forcée de ${user.username} par l'administrateur`,
        metadata_json: { adminUserId, revokedCount },
    });

    logger.security(`Déconnexion forcée: ${user.username}`, { userId, adminUserId, revokedCount });
    return { success: true, revokedCount };
}

module.exports = { listUsers, banUser, unbanUser, resetPassword, forceLogout };