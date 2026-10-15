const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { Op } = require('sequelize');
const { createHash, randomBytes } = require('crypto');

const config = require('../config');
const logger = require('../lib/logger');
const { generateId, PREFIXES } = require('../lib/ids');
const { incrWithTTL } = require('../lib/redis');
const { User, TeamMember, RefreshToken, Setting } = require('../models');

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
const LOGIN_RATE_WINDOW = 15 * 60 * 1000;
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
        jwtid: generateId('tok'),
    });
}

function generateRefreshTokenRaw() {
    return 'rt_' + randomBytes(32).toString('base64url');
}

function hashRefreshToken(rawToken) {
    return createHash('sha256').update(rawToken).digest('hex');
}

async function register({ username, fullName, email, password, ip, userAgent }) {
    const registrationSetting = await Setting.findByPk('registrationOpen');
    if (registrationSetting && registrationSetting.value === 'false') {
        throw new RegistrationClosedError();
    }

    const pwdErrors = validatePasswordStrength(password);
    if (pwdErrors.length > 0) {
        throw new AuthWeakPasswordError(pwdErrors);
    }

    const existingUser = await User.findOne({
        where: { [Op.or]: [{ username }, { email }] },
    });

    if (existingUser) {
        if (existingUser.username.toLowerCase() === username.toLowerCase()) throw new UsernameTakenError();
        throw new EmailTakenError();
    }

    const userId = generateId(PREFIXES.USER);
    const passwordHash = await bcrypt.hash(password, config.security.bcryptRounds);

    const user = await User.create({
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
    const rateCount = await incrWithTTL(rateKey, LOGIN_RATE_WINDOW / 1000);
    if (rateCount > LOGIN_RATE_MAX) {
        logger.security(`Rate limit login dépassé: ${username} depuis ${ip}`);
        throw new AuthAccountLockedError(Math.ceil(LOGIN_RATE_WINDOW / 1000));
    }

    const lockKey = `login:lock:${username.toLowerCase()}`;
    const lockCount = await incrWithTTL(lockKey, LOGIN_LOCKOUT_SECONDS);
    if (lockCount > LOGIN_MAX_ATTEMPTS) {
        logger.security(`Compte verrouillé: ${username}`, { ip, attempts: lockCount });
        throw new AuthAccountLockedError(LOGIN_LOCKOUT_SECONDS);
    }

    const user = await User.findOne({ where: { username } });
    if (!user) {
        await incrWithTTL(lockKey, LOGIN_LOCKOUT_SECONDS);
        throw new AuthInvalidCredentialsError();
    }

    if (user.is_banned) {
        logger.security(`Tentative login utilisateur banni: ${username}`, { ip });
        throw new AuthInvalidCredentialsError();
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
        await incrWithTTL(lockKey, LOGIN_LOCKOUT_SECONDS);
        logger.security(`Échec login: ${username}`, { ip });
        throw new AuthInvalidCredentialsError();
    }

    const { getRedisClient } = require('../config/redis');
    try {
        const redis = getRedisClient();
        await redis.del(lockKey);
        await redis.del(rateKey);
    } catch (err) {
        logger.warn('Impossible de réinitialiser compteurs login', { error: err.message });
    }

    const membership = await TeamMember.findOne({ where: { user_id: user.id } });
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
    const storedToken = await RefreshToken.findOne({ where: { token_hash: tokenHash } });

    if (!storedToken) {
        logger.security('Refresh token inconnu utilisé', { ip });
        throw new AuthRefreshInvalidError();
    }

    if (storedToken.revoked) {
        logger.security('Refresh token réutilisé (vol suspect) — révocation famille', { familyId: storedToken.family_id, ip });
        await revokeTokenFamily(storedToken.family_id);
        throw new AuthRefreshInvalidError();
    }

    if (new Date(storedToken.expires_at) < new Date()) {
        await storedToken.update({ revoked: true, revoked_at: new Date() });
        throw new AuthRefreshInvalidError();
    }

    const user = await User.findByPk(storedToken.user_id);
    if (!user || user.is_banned) {
        throw new AuthRefreshInvalidError();
    }

    const membership = await TeamMember.findOne({ where: { user_id: user.id } });

    const newTokenId = generateId(PREFIXES.REFRESH_TOKEN);
    await storedToken.update({ revoked: true, revoked_at: new Date(), replaced_by: newTokenId });

    const accessToken = generateAccessToken(user, membership);
    const newRefreshTokenRaw = generateRefreshTokenRaw();
    const newRefreshTokenHash = hashRefreshToken(newRefreshTokenRaw);
    const expiresIn = parseExpiresIn(config.jwt.refreshExpiresIn);

    await RefreshToken.create({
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
    const tokenHash = hashRefreshToken(refreshTokenRaw);
    const storedToken = await RefreshToken.findOne({ where: { token_hash: tokenHash } });

    if (storedToken && !storedToken.revoked) {
        await storedToken.update({ revoked: true, revoked_at: new Date() });
        logger.info(`Logout: user ${storedToken.user_id}`);
    }
    return { success: true };
}

async function issueTokens(user, membership, ip, userAgent) {
    const accessToken = generateAccessToken(user, membership);
    const refreshTokenRaw = generateRefreshTokenRaw();
    const refreshTokenHash = hashRefreshToken(refreshTokenRaw);
    const familyId = generateId('fam');
    const expiresIn = parseExpiresIn(config.jwt.refreshExpiresIn);

    await RefreshToken.create({
        user_id: user.id,
        token_hash: refreshTokenHash,
        family_id: familyId,
        expires_at: new Date(Date.now() + expiresIn * 1000),
        ip_address: ip,
        user_agent: userAgent,
    });

    return { accessToken, refreshTokenRaw, refreshTokenExpiresIn: expiresIn };
}

async function revokeTokenFamily(familyId) {
    await RefreshToken.update(
        { revoked: true, revoked_at: new Date() },
        { where: { family_id: familyId, revoked: false } }
    );
}

function parseExpiresIn(str) {
    const match = str.match(/^(\d+)(s|m|h|d)$/);
    if (!match) return 3600;
    const value = parseInt(match[1], 10);
    const unit = match[2];
    const multipliers = { s: 1, m: 60, h: 3600, d: 86400 };
    return value * multipliers[unit];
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

module.exports = {
    register,
    login,
    refresh,
    logout,
    validatePasswordStrength,
    generateAccessToken,
    formatUserResponse,
};