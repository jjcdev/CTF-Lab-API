const jwt = require('jsonwebtoken');
const config = require('../config');
const logger = require('../lib/logger');
const { AuthTokenExpiredError, AuthInvalidCredentialsError } = require('../lib/errors');
const models = require('../models');

/**
 * Middleware qui vérifie le JWT access token
 * Injecte req.user avec les infos du token + données fraîches de la BDD
 */
async function authenticate(req, res, next) {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            throw new AuthInvalidCredentialsError();
        }

        const token = authHeader.substring(7);

        let decoded;
        try {
            decoded = jwt.verify(token, config.jwt.accessSecret);
        } catch (err) {
            if (err.name === 'TokenExpiredError') {
                throw new AuthTokenExpiredError();
            }
            throw new AuthInvalidCredentialsError();
        }

        // Récupérer l'utilisateur frais de la BDD (vérif bannissement, etc.)
        const user = await models.User.findByPk(decoded.sub);
        if (!user) {
            throw new AuthInvalidCredentialsError();
        }

        if (user.is_banned) {
            logger.security(`Utilisateur banni a tenté d'accéder: ${user.username}`, {
                userId: user.id,
                ip: req.ip,
            });
            throw new AuthInvalidCredentialsError();
        }

        // Récupérer la membership équipe (peut avoir changé)
        const membership = await models.TeamMember.findOne({
            where: { user_id: user.id },
        });

        // Injection dans req
        req.user = {
            id: user.id,
            username: user.username,
            role: user.role,
            mustChangePassword: user.must_change_password,
            teamId: membership?.team_id || null,
            teamRole: membership?.role || null,
            // Données complètes pour les services
            _user: user,
            _membership: membership,
        };

        next();
    } catch (err) {
        next(err);
    }
}

/**
 * Middleware optionnel : authentifie si token présent, sinon continue
 */
async function optionalAuth(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return next();
    }
    return authenticate(req, res, next);
}

module.exports = { authenticate, optionalAuth };