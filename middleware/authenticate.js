const jwt = require('jsonwebtoken');
const config = require('../config');
const { AuthTokenExpiredError, AuthInvalidCredentialsError } = require('../lib/errors');
const models = require('../models');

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

        const user = await models.User.findByPk(decoded.sub);
        if (!user) throw new AuthInvalidCredentialsError();
        if (user.is_banned) throw new AuthInvalidCredentialsError();

        const membership = await models.TeamMember.findOne({ where: { user_id: user.id } });

        req.user = {
            id: user.id,
            username: user.username,
            role: user.role,
            teamId: membership?.team_id || null,
            teamRole: membership?.role || null,
            _user: user,
            _membership: membership
        };

        next();
    } catch (err) {
        next(err);
    }
}

function authenticateOptional(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        req.user = null;
        return next();
    }
    authenticate(req, res, next);
}

module.exports = { authenticate, authenticateOptional };