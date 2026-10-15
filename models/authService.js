const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { Op } = require('sequelize');
const { createHash, randomBytes } = require('crypto');

const config = require('../config');
const logger = require('../lib/logger');
const { generateId, PREFIXES } = require('../lib/ids');
const { incrWithTTL } = require('../lib/redis');
const models = require('.');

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

// ============================================
// CONSTANTES INTERNES
// ============================================
const LOGIN_MAX_ATTEMPTS = 10;
const LOGIN_LOCKOUT_SECONDS = 15 * 60; // 15 min
const LOGIN_RATE_WINDOW = 15 * 60 * 1000; // 15 min
const LOGIN_RATE_MAX = 5;

// ============================================
// VALIDATION MOT DE PASSE
// ============================================
function validatePasswordStrength(password) {
    const policy = constants.PASSWORD_POLICY;
    const errors = [];

    if (password.length < policy.minLength) {
        errors.push(`Minimum ${policy.minLength} caractères`);
    }
    if (policy.requireUppercase && !/[A-Z]/.test(password)) {
        errors.push('Au moins une majuscule');
    }
    if (policy.requireLowercase && !/[a-z]/.test(password)) {
        errors.push('Au moins une minuscule');
    }
    if (policy.requireDigit && !/[0-9]/.test(password)) {
        errors.push('Au moins un chiffre');
    }
    if (policy.requireSpecial && !/[!@#$%^&*(),.?":{}|<>]/.test(password)) {
        errors.push('Au moins un caractère spécial');
    }

    return errors;
}

// ============================================
// GÉNÉRATION JWT
// ============================================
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
    return models.RefreshToken.generateRawToken();
}

function hashRefreshToken(rawToken) {
    return createHash('sha256').update(rawToken).digest('hex');
}

// ============================================
// REGISTER
// ============================================
async function register({ username, fullName, email, password, ip, userAgent }) {
    // 1. Vérifier inscriptions ouvertes
    const registrationSetting = await models.Setting.findByPk('registration_open');
    if (registrationSetting && registrationSetting.value === 'false') {
        throw new RegistrationClosedError();
    }

    // 2. Valider force du mot de passe
    const pwdErrors = validatePasswordStrength(password);
    if (pwdErrors.length > 0) {
        throw new AuthWeakPasswordError(pwdErrors);
    }

    // 3. Vérifier unicité username/email
    const existingUser = await models.User.findOne({
        where: {
            [Op.or]: [{ username }, { email }],
        },
    });

    if (existingUser) {
        if (existingUser.username.toLowerCase() === username.toLowerCase()) {
            throw new UsernameTakenError();
        }
        throw new EmailTakenError();
    }

    // 4. Créer l'utilisateur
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

    // 5. Générer tokens
    const { accessToken, refreshTokenRaw, refreshTokenExpiresIn } = await issueTokens(user, null, ip, userAgent);

    return {
        user: formatUserResponse(user, null),
        accessToken,
        refreshToken: refreshTokenRaw,
        expiresIn: refreshTokenExpiresIn,
    };
}

// ============================================
// LOGIN
// ============================================
async function login({ username, password, ip, userAgent }) {
    // 1. Rate limiting global (5 tentatives / 15 min)
    const rateKey = `login:rate:${ip}:${username.toLowerCase()}`;
    const rateCount = await incrWithTTL(rateKey, LOGIN_RATE_WINDOW / 1000);
    if (rateCount > LOGIN_RATE_MAX) {
        logger.security(`Rate limit login dépassé: ${username} depuis ${ip}`);
        throw new AuthAccountLockedError(Math.ceil(LOGIN_RATE_WINDOW / 1000));
    }

    // 2. Vérifier verrouillage compte
    const lockKey = `login:lock:${username.toLowerCase()}`;
    const lockCount = await incrWithTTL(lockKey, LOGIN_LOCKOUT_SECONDS);
    if (lockCount > LOGIN_MAX_ATTEMPTS) {
        logger.security(`Compte verrouillé: ${username}`, { ip, attempts: lockCount });
        throw new AuthAccountLockedError(LOGIN_LOCKOUT_SECONDS);
    }

    // 3. Trouver l'utilisateur
    const user = await models.User.findOne({ where: { username } });
    if (!user) {
        // On incrémente quand même pour éviter l'enumération
        await incrWithTTL(lockKey, LOGIN_LOCKOUT_SECONDS);
        throw new AuthInvalidCredentialsError();
    }

    // 4. Vérifier bannissement
    if (user.is_banned) {
        logger.security(`Tentative login utilisateur banni: ${username}`, { ip });
        throw new AuthInvalidCredentialsError();
    }

    // 5. Vérifier mot de passe
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
        await incrWithTTL(lockKey, LOGIN_LOCKOUT_SECONDS);
        logger.security(`Échec login: ${username}`, { ip });
        throw new AuthInvalidCredentialsError();
    }

    // 6. Réinitialiser le compteur de tentatives
    const { getRedisClient } = require('../config/redis');
    try {
        const redis = getRedisClient();
        await redis.del(lockKey);
        await redis.del(rateKey);
    } catch (err) {
        logger.warn('Impossible de réinitialiser compteurs login', { error: err.message });
    }

    // 7. Récupérer l'équipe de l'utilisateur
    const membership = await models.TeamMember.findOne({
        where: { user_id: user.id },
    });

    // 8. Mettre à jour last_login_at
    await user.update({ last_login_at: new Date() });

    logger.info(`Login réussi: ${username}`, { userId: user.id, ip });

    // 9. Générer tokens
    const { accessToken, refreshTokenRaw, refreshTokenExpiresIn } = await issueTokens(user, membership, ip, userAgent);

    return {
        user: formatUserResponse(user, membership),
        accessToken,
        refreshToken: refreshTokenRaw,
        expiresIn: refreshTokenExpiresIn,
    };
}

// ============================================
// REFRESH
// ============================================
async function refresh({ refreshTokenRaw, ip, userAgent }) {
    // 1. Hasher et chercher en BDD
    const tokenHash = hashRefreshToken(refreshTokenRaw);
    const storedToken = await models.RefreshToken.findOne({
        where: { token_hash: tokenHash },
    });

    // 2. Vérifications
    if (!storedToken) {
        logger.security('Refresh token inconnu utilisé', { ip });
        throw new AuthRefreshInvalidError();
    }

    if (storedToken.revoked) {
        // Détection de réutilisation = vol potentiel → révoquer toute la famille
        logger.security('Refresh token réutilisé (vol suspect) — révocation famille', {
            familyId: storedToken.family_id,
            ip,
        });
        await revokeTokenFamily(storedToken.family_id);
        throw new AuthRefreshInvalidError();
    }

    if (new Date(storedToken.expires_at) < new Date()) {
        await storedToken.update({ revoked: true, revoked_at: new Date() });
        throw new AuthRefreshInvalidError();
    }

    // 3. Récupérer l'utilisateur
    const user = await models.User.findByPk(storedToken.user_id);
    if (!user || user.is_banned) {
        throw new AuthRefreshInvalidError();
    }

    // 4. Récupérer l'équipe actuelle
    const membership = await models.TeamMember.findOne({
        where: { user_id: user.id },
    });

    // 5. Marquer l'ancien token comme remplacé
    const newTokenId = generateId(PREFIXES.REFRESH_TOKEN);
    await storedToken.update({
        revoked: true,
        revoked_at: new Date(),
        replaced_by: newTokenId,
    });

    // 6. Émettre de nouveaux tokens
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

    return {
        accessToken,
        refreshToken: newRefreshTokenRaw,
        expiresIn,
    };
}

// ============================================
// LOGOUT
// ============================================
async function logout({ refreshTokenRaw }) {
    const tokenHash = hashRefreshToken(refreshTokenRaw);
    const storedToken = await models.RefreshToken.findOne({
        where: { token_hash: tokenHash },
    });

    if (storedToken && !storedToken.revoked) {
        await storedToken.update({ revoked: true, revoked_at: new Date() });
        logger.info(`Logout: user ${storedToken.user_id}`);
    }

    return { success: true };
}

// ============================================
// HELPERS
// ============================================
async function issueTokens(user, membership, ip, userAgent) {
    const accessToken = generateAccessToken(user, membership);
    const refreshTokenRaw = generateRefreshTokenRaw();
    const refreshTokenHash = hashRefreshToken(refreshTokenRaw);
    const familyId = generateId('fam');
    const expiresIn = parseExpiresIn(config.jwt.refreshExpiresIn);

    await models.RefreshToken.create({
        user_id: user.id,
        token_hash: refreshTokenHash,
        family_id: familyId,
        expires_at: new Date(Date.now() + expiresIn * 1000),
        ip_address: ip,
        user_agent: userAgent,
    });

    return {
        accessToken,
        refreshTokenRaw,
        refreshTokenExpiresIn: expiresIn,
    };
}

async function revokeTokenFamily(familyId) {
    await models.RefreshToken.update(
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
            // Le nom sera complété par le contrôleur via include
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