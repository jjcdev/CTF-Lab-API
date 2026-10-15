const jwt = require('jsonwebtoken');
const config = require('../config');
const logger = require('../lib/logger');
const { AuthTokenExpiredError, AuthInvalidCredentialsError } = require('../lib/errors');
const { User, TeamMember } = require('../models');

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
            if (err.name === 'TokenExpiredError') throw new AuthTokenExpiredError();
            throw new AuthInvalidCredentialsError();
        }

        const user = await User.findByPk(decoded.sub);
        if (!user) throw new AuthInvalidCredentialsError();
        if (user.is_banned) {
            logger.security(`Utilisateur banni a tenté d'accéder: ${user.username}`, { userId: user.id, ip: req.ip });
            throw new AuthInvalidCredentialsError();
        }

        const membership = await TeamMember.findOne({ where: { user_id: user.id } });

        req.user = {
            id: user.id, username: user.username, role: user.role, mustChangePassword: user.must_change_password,
            teamId: membership?.team_id || null, teamRole: membership?.role || null,
            _user: user, _membership: membership,
        };
        next();
    } catch (err) {
        next(err);
    }
}

async function optionalAuth(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return next();
    return authenticate(req, res, next);
}

module.exports = { authenticate, optionalAuth };