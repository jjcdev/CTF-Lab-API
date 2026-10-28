const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { Op } = require('sequelize');
const { createHash, randomBytes } = require('crypto');

const config = require('../config');
const logger = require('../lib/logger');
const { generateId, PREFIXES } = require('../lib/ids');
const { incrWithTTL } = require('../lib/redis');
const models = require('../models');

const {
    AuthInvalidCredentialsError,
    AuthAccountLockedError,
    AuthWeakPasswordError,
    AuthRefreshInvalidError,
    UsernameTakenError,
    EmailTakenError,
    RegistrationClosedError,
} = require('../lib/errors');
const constants = require('../lib/constants');

const LOGIN_MAX_ATTEMPTS = 10;
const LOGIN_LOCKOUT_SECONDS = 15 * 60;
const LOGIN_RATE_WINDOW = 15 * 60;
const LOGIN_RATE_MAX = 5;

function validatePasswordStrength(password) {
    const policy = constants.PASSWORD_POLICY;
    const errors = [];

    if (password.length < policy.minLength) errors.push(`Minimum ${policy.minLength} caractères`);
    if (policy.requireUppercase && !/[A-Z]/.test(password)) errors.push('Au moins une majuscule');
    if (policy.requireLowercase && !/[a-z]/.test(password)) errors.push('Au moins une minuscule');
    if (policy.requireDigit && !/[0-9]/.test(password)) errors.push('Au moins un chiffre');
    if (policy.requireSpecial && !/[!@#$%^&*(),.?":{}|<>]/.test(password)) errors.push('Au moins un caractère spécial');

    return errors;
}

function generateAccessToken(user, teamMembership) {
    const payload = {
        sub: user.id,
        username: user.username,
        role: user.role,
        teamId: teamMembership?.team_id || null,
        teamRole: teamMembership?.role || null,
    };

    return jwt.sign(payload, config.jwt.accessSecret, {
        expiresIn: config.jwt.accessExpiresIn,
        jwtid: generateId(PREFIXES.JWT),
    });
}

function generateRefreshTokenRaw() {
    return 'rt_' + randomBytes(32).toString('base64url');
}

function hashRefreshToken(rawToken) {
    return createHash('sha256').update(rawToken).digest('hex');
}

function parseExpiresIn(str) {
    if (!str) return 3600;
    const match = String(str).match(/^(\d+)(s|m|h|d)$/);
    if (!match) return parseInt(str, 10) || 3600;
    const value = parseInt(match[1], 10);
    const unit = match[2];
    const multipliers = { s: 1, m: 60, h: 3600, d: 86400 };
    return value * multipliers[unit];
}

async function issueTokens(user, membership, ip, userAgent) {
    const accessToken = generateAccessToken(user, membership);
    const refreshTokenRaw = generateRefreshTokenRaw();
    const refreshTokenHash = hashRefreshToken(refreshTokenRaw);
    const familyId = generateId(PREFIXES.REFRESH_FAMILY);
    const expiresInSeconds = parseExpiresIn(config.jwt.refreshExpiresIn);

    await models.RefreshToken.create({
        user_id: user.id,
        token_hash: refreshTokenHash,
        family_id: familyId,
        expires_at: new Date(Date.now() + expiresInSeconds * 1000),
        ip_address: ip,
        user_agent: userAgent,
    });

    return { accessToken, refreshTokenRaw, refreshTokenExpiresIn: expiresInSeconds };
}

async function revokeTokenFamily(familyId) {
    await models.RefreshToken.update(
        { revoked: true, revoked_at: new Date() },
        { where: { family_id: familyId, revoked: false } }
    );
    logger.security(`Famille de tokens révoquée: ${familyId}`);
}

function formatUserResponse(user, membership) {
    return {
        id: user.id,
        username: user.username,
        fullName: user.full_name,
        email: user.email,
        avatarUrl: user.avatar_url,
        role: user.role,
        mustChangePassword: user.must_change_password,
        team: membership ? {
            id: membership.team_id,
            isCaptain: membership.role === 'captain',
        } : null,
    };
}

async function register({ username, fullName, email, password, ip, userAgent }) {
    const registrationSetting = await models.Setting.findByPk('registrationOpen');
    if (registrationSetting && registrationSetting.value === 'false') {
        throw new RegistrationClosedError();
    }

    const pwdErrors = validatePasswordStrength(password);
    if (pwdErrors.length > 0) throw new AuthWeakPasswordError(pwdErrors);

    const existingUser = await models.User.findOne({
        where: { [Op.or]: [{ username }, { email }] },
    });

    if (existingUser) {
        if (existingUser.username.toLowerCase() === username.toLowerCase()) throw new UsernameTakenError();
        throw new EmailTakenError();
    }

    const userId = generateId(PREFIXES.USER);
    const passwordHash = await bcrypt.hash(password, config.security.bcryptRounds);

    const user = await models.User.create({
        id: userId,
        username,
        full_name: fullName,
        email,
        password_hash: passwordHash,
        role: 'user',
        must_change_password: false,
    });

    logger.security(`Nouvel utilisateur inscrit: ${username}`, { userId, ip });

    const { accessToken, refreshTokenRaw, refreshTokenExpiresIn } = await issueTokens(user, null, ip, userAgent);

    return {
        user: formatUserResponse(user, null),
        accessToken,
        refreshToken: refreshTokenRaw,
        expiresIn: refreshTokenExpiresIn,
    };
}

async function login({ username, password, ip, userAgent }) {
    const rateKey = `login:rate:${ip}:${username.toLowerCase()}`;
    const rateCount = await incrWithTTL(rateKey, LOGIN_RATE_WINDOW);
    if (rateCount > LOGIN_RATE_MAX) {
        logger.security(`Rate limit login dépassé: ${username} depuis ${ip}`);
        throw new AuthAccountLockedError(LOGIN_RATE_WINDOW);
    }

    const lockStatusKey = `login:status:locked:${username.toLowerCase()}`;
    const { getRedisClient } = require('../config/redis');
    try {
        const redis = getRedisClient();
        const isHardLocked = await redis.exists(lockStatusKey);
        if (isHardLocked) {
            const ttl = await redis.ttl(lockStatusKey);
            logger.security(`Tentative login sur compte verrouillé: ${username}`, { ip });
            throw new AuthAccountLockedError(ttl > 0 ? ttl : LOGIN_LOCKOUT_SECONDS);
        }
    } catch (err) {
        if (err instanceof AuthAccountLockedError) throw err;
        logger.warn('Impossible de vérifier le verrouillage de compte', { error: err.message });
    }

    const user = await models.User.findOne({ where: { username } });
    if (!user) {
        try {
            const redis = getRedisClient();
            const attempts = await redis.incr(`login:fail:${username.toLowerCase()}`);
            await redis.expire(`login:fail:${username.toLowerCase()}`, LOGIN_LOCKOUT_SECONDS);
            if (attempts >= LOGIN_MAX_ATTEMPTS) {
                await redis.set(lockStatusKey, '1', 'EX', LOGIN_LOCKOUT_SECONDS);
                await redis.del(`login:fail:${username.toLowerCase()}`);
            }
        } catch (e) {
            logger.warn('Redis indisponible pour compteur échec', { error: e.message });
        }
        throw new AuthInvalidCredentialsError();
    }

    if (user.is_banned) {
        logger.security(`Tentative login utilisateur banni: ${username}`, { ip });
        throw new AuthInvalidCredentialsError();
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
        try {
            const redis = getRedisClient();
            const attempts = await redis.incr(`login:fail:${username.toLowerCase()}`);
            await redis.expire(`login:fail:${username.toLowerCase()}`, LOGIN_LOCKOUT_SECONDS);
            if (attempts >= LOGIN_MAX_ATTEMPTS) {
                await redis.set(lockStatusKey, '1', 'EX', LOGIN_LOCKOUT_SECONDS);
                await redis.del(`login:fail:${username.toLowerCase()}`);
                logger.security(`Compte verrouillé après échecs: ${username}`, { ip });
            }
        } catch (e) {
            logger.warn('Redis indisponible pour compteur échec', { error: e.message });
        }
        logger.security(`Échec login: ${username}`, { ip });
        throw new AuthInvalidCredentialsError();
    }

    try {
        const redis = getRedisClient();
        await redis.del(`login:fail:${username.toLowerCase()}`);
        await redis.del(lockStatusKey);
        await redis.del(rateKey);
    } catch (e) {
        logger.warn('Impossible de réinitialiser compteurs login', { error: e.message });
    }

    const membership = await models.TeamMember.findOne({ where: { user_id: user.id } });
    await user.update({ last_login_at: new Date() });

    logger.info(`Login réussi: ${username}`, { userId: user.id, ip });

    const { accessToken, refreshTokenRaw, refreshTokenExpiresIn } = await issueTokens(user, membership, ip, userAgent);

    return {
        user: formatUserResponse(user, membership),
        accessToken,
        refreshToken: refreshTokenRaw,
        expiresIn: refreshTokenExpiresIn,
    };
}

async function refresh({ refreshTokenRaw, ip, userAgent }) {
    const tokenHash = hashRefreshToken(refreshTokenRaw);
    const storedToken = await models.RefreshToken.findOne({ where: { token_hash: tokenHash } });

    if (!storedToken) {
        logger.security('Refresh token inconnu utilisé', { ip });
        throw new AuthRefreshInvalidError();
    }

    if (storedToken.revoked) {
        logger.security('Refresh token réutilisé — révocation famille', {
            familyId: storedToken.family_id, ip,
        });
        await revokeTokenFamily(storedToken.family_id);
        throw new AuthRefreshInvalidError();
    }

    if (new Date(storedToken.expires_at) < new Date()) {
        await storedToken.update({ revoked: true, revoked_at: new Date() });
        throw new AuthRefreshInvalidError();
    }

    const user = await models.User.findByPk(storedToken.user_id);
    if (!user || user.is_banned) throw new AuthRefreshInvalidError();

    const membership = await models.TeamMember.findOne({ where: { user_id: user.id } });

    const newTokenId = generateId(PREFIXES.REFRESH_TOKEN);
    await storedToken.update({ revoked: true, revoked_at: new Date(), replaced_by: newTokenId });

    const accessToken = generateAccessToken(user, membership);
    const newRefreshTokenRaw = generateRefreshTokenRaw();
    const newRefreshTokenHash = hashRefreshToken(newRefreshTokenRaw);
    const expiresIn = parseExpiresIn(config.jwt.refreshExpiresIn);

    await models.RefreshToken.create({
        id: newTokenId,
        user_id: user.id,
        token_hash: newRefreshTokenHash,
        family_id: storedToken.family_id,
        expires_at: new Date(Date.now() + expiresIn * 1000),
        ip_address: ip,
        user_agent: userAgent,
    });

    return { accessToken, refreshToken: newRefreshTokenRaw, expiresIn };
}

async function logout({ refreshTokenRaw }) {
    if (!refreshTokenRaw) return { success: true };
    const tokenHash = hashRefreshToken(refreshTokenRaw);
    const storedToken = await models.RefreshToken.findOne({ where: { token_hash: tokenHash } });
    if (storedToken && !storedToken.revoked) {
        await storedToken.update({ revoked: true, revoked_at: new Date() });
        logger.info(`Logout: user ${storedToken.user_id}`);
    }
    return { success: true };
}

module.exports = {
    register, login, refresh, logout,
    validatePasswordStrength, generateAccessToken, formatUserResponse,
};