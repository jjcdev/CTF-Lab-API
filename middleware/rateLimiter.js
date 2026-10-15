const rateLimit = require('express-rate-limit');
const config = require('../config');
const { RateLimitedError } = require('../lib/errors');
const constants = require('../lib/constants');
const logger = require('../lib/logger');
const { rateLimitIncr } = require('../lib/redis');

/**
 * Rate limiter Redis (distribué)
 */
function createRedisLimiter({ windowMs, max, keyGenerator }) {
    const windowSeconds = Math.ceil(windowMs / 1000);

    return async (req, res, next) => {
        const key = keyGenerator ? keyGenerator(req) : `ratelimit:${req.ip}:${req.path}`;

        try {
            const { count, ttl } = await rateLimitIncr(key, windowSeconds);

            // Headers standards
            res.set({
                'X-RateLimit-Limit': max,
                'X-RateLimit-Remaining': Math.max(0, max - count),
                'X-RateLimit-Reset': ttl,
            });

            if (count > max) {
                logger.security(`Rate limit Redis atteint: ${req.ip} sur ${req.path}`, {
                    key,
                    count,
                    max,
                });

                const error = new RateLimitedError(ttl);
                return res.status(error.statusCode).json(error.toJSON());
            }

            next();
        } catch (err) {
            // Si Redis échoue, on laisse passer (fail-open)
            logger.error('Redis rate limiter échoué, fail-open', { error: err.message });
            next();
        }
    };
}

/**
 * Rate limiter express-rate-limit (fallback si Redis indisponible)
 */
function createLocalLimiter({ windowMs, max, keyGenerator, skipSuccessfulRequests = false }) {
    return rateLimit({
        windowMs,
        max,
        keyGenerator: keyGenerator || ((req) => req.ip),
        skipSuccessfulRequests,
        standardHeaders: true,
        legacyHeaders: false,
        handler: (req, res) => {
            const retryAfterSeconds = Math.ceil(windowMs / 1000);
            logger.security(`Rate limit local atteint: ${req.ip} sur ${req.path}`);
            const error = new RateLimitedError(retryAfterSeconds);
            res.status(error.statusCode).json(error.toJSON());
        },
    });
}

// Rate limiters prédéfinis (Redis)
const loginLimiter = createRedisLimiter({
    windowMs: constants.RATE_LIMITS.login.windowMs,
    max: constants.RATE_LIMITS.login.max,
    keyGenerator: (req) => `ratelimit:login:${req.body.username || req.ip}`,
});

const registerLimiter = createRedisLimiter({
    windowMs: constants.RATE_LIMITS.register.windowMs,
    max: constants.RATE_LIMITS.register.max,
    keyGenerator: (req) => `ratelimit:register:${req.ip}`,
});

const submitLimiter = createRedisLimiter({
    windowMs: constants.RATE_LIMITS.submit.windowMs,
    max: constants.RATE_LIMITS.submit.max,
    keyGenerator: (req) => `ratelimit:submit:${req.user?.id || req.ip}`,
});

const globalLimiter = createLocalLimiter({
    windowMs: constants.RATE_LIMITS.global.windowMs,
    max: constants.RATE_LIMITS.global.max,
});

module.exports = {
    createRedisLimiter,
    createLocalLimiter,
    loginLimiter,
    registerLimiter,
    submitLimiter,
    globalLimiter,
};