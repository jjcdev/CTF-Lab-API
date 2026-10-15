const rateLimit = require('express-rate-limit');
const config = require('../config');
const { RateLimitedError } = require('../lib/errors');
const constants = require('../lib/constants');
const logger = require('../lib/logger');

function createLimiter({ windowMs, max, keyGenerator, skipSuccessfulRequests = false }) {
    return rateLimit({
        windowMs, max, keyGenerator: keyGenerator || ((req) => req.ip), skipSuccessfulRequests,
        standardHeaders: true, legacyHeaders: false,
        handler: (req, res) => {
            const retryAfterSeconds = Math.ceil(windowMs / 1000);
            logger.security(`Rate limit atteint: ${req.ip} sur ${req.path}`);
            const error = new RateLimitedError(retryAfterSeconds);
            res.status(error.statusCode).json(error.toJSON());
        },
    });
}

const loginLimiter = createLimiter({ windowMs: constants.RATE_LIMITS.login.windowMs, max: constants.RATE_LIMITS.login.max, keyGenerator: (req) => `login:${req.body.username || req.ip}` });
const registerLimiter = createLimiter({ windowMs: constants.RATE_LIMITS.register.windowMs, max: constants.RATE_LIMITS.register.max, keyGenerator: (req) => `register:${req.ip}` });
const submitLimiter = createLimiter({ windowMs: constants.RATE_LIMITS.submit.windowMs, max: constants.RATE_LIMITS.submit.max, keyGenerator: (req) => `submit:${req.user?.id || req.ip}` });
const globalLimiter = createLimiter({ windowMs: constants.RATE_LIMITS.global.windowMs, max: constants.RATE_LIMITS.global.max });

module.exports = { createLimiter, loginLimiter, registerLimiter, submitLimiter, globalLimiter };