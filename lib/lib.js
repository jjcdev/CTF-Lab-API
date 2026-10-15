const { getRedisClient } = require('../config/redis');
const logger = require('./logger');

/**
 * ============================================
 * CACHE
 * ============================================
 */

/**
 * Récupère une valeur du cache
 * @param {string} key - Clé
 * @returns {Promise<any|null>} Valeur désérialisée ou null
 */
async function cacheGet(key) {
    try {
        const client = getRedisClient();
        const value = await client.get(key);
        return value ? JSON.parse(value) : null;
    } catch (err) {
        logger.error('Redis cacheGet échoué', { key, error: err.message });
        return null;
    }
}

/**
 * Stocke une valeur en cache avec TTL
 * @param {string} key - Clé
 * @param {any} value - Valeur à sérialiser
 * @param {number} ttlSeconds - Durée de vie en secondes
 */
async function cacheSet(key, value, ttlSeconds) {
    try {
        const client = getRedisClient();
        await client.setEx(key, ttlSeconds, JSON.stringify(value));
    } catch (err) {
        logger.error('Redis cacheSet échoué', { key, error: err.message });
    }
}

/**
 * Supprime une clé du cache
 */
async function cacheDel(key) {
    try {
        const client = getRedisClient();
        await client.del(key);
    } catch (err) {
        logger.error('Redis cacheDel échoué', { key, error: err.message });
    }
}

/**
 * Supprime plusieurs clés (pattern)
 */
async function cacheDelPattern(pattern) {
    try {
        const client = getRedisClient();
        const keys = await client.keys(pattern);
        if (keys.length > 0) {
            await client.del(keys);
        }
    } catch (err) {
        logger.error('Redis cacheDelPattern échoué', { pattern, error: err.message });
    }
}

/**
 * ============================================
 * RATE LIMITING
 * ============================================
 */

/**
 * Incrémente un compteur de rate limit
 * @param {string} key - Clé (ex: "ratelimit:login:192.168.1.10")
 * @param {number} windowSeconds - Fenêtre de temps
 * @returns {Promise<{count: number, ttl: number}>} Compteur actuel et TTL restant
 */
async function rateLimitIncr(key, windowSeconds) {
    try {
        const client = getRedisClient();
        
        const count = await client.incr(key);
        
        // Si premier incrément, on définit le TTL
        if (count === 1) {
            await client.expire(key, windowSeconds);
        }
        
        const ttl = await client.ttl(key);
        
        return { count, ttl };
    } catch (err) {
        logger.error('Redis rateLimitIncr échoué', { key, error: err.message });
        return { count: 0, ttl: 0 };
    }
}

/**
 * Vérifie si une clé est dans la fenêtre de rate limit
 */
async function rateLimitCheck(key, maxRequests) {
    const { count } = await rateLimitIncr(key, 60); // TTL par défaut 60s
    return count <= maxRequests;
}

/**
 * ============================================
 * INCRÉMENTS ATOMIQUES
 * ============================================
 */

/**
 * Incrémente un compteur (ex: tentatives de login)
 */
async function incr(key) {
    try {
        const client = getRedisClient();
        return await client.incr(key);
    } catch (err) {
        logger.error('Redis incr échoué', { key, error: err.message });
        return 0;
    }
}

/**
 * Incrémente avec TTL
 */
async function incrWithTTL(key, ttlSeconds) {
    try {
        const client = getRedisClient();
        const count = await client.incr(key);
        if (count === 1) {
            await client.expire(key, ttlSeconds);
        }
        return count;
    } catch (err) {
        logger.error('Redis incrWithTTL échoué', { key, error: err.message });
        return 0;
    }
}

/**
 * ============================================
 * VERROUS (LOCKS)
 * ============================================
 */

/**
 * Acquiert un verrou distribué
 * @param {string} key - Clé du verrou
 * @param {number} ttlSeconds - Durée de vie auto (sécurité anti-deadlock)
 * @returns {Promise<boolean>} true si verrou acquis
 */
async function lockAcquire(key, ttlSeconds = 10) {
    try {
        const client = getRedisClient();
        const result = await client.set(key, 'locked', {
            NX: true,
            EX: ttlSeconds,
        });
        return result === 'OK';
    } catch (err) {
        logger.error('Redis lockAcquire échoué', { key, error: err.message });
        return false;
    }
}

/**
 * Libère un verrou
 */
async function lockRelease(key) {
    try {
        const client = getRedisClient();
        await client.del(key);
    } catch (err) {
        logger.error('Redis lockRelease échoué', { key, error: err.message });
    }
}

/**
 * ============================================
 * LISTES (queues simples)
 * ============================================
 */

/**
 * Ajoute un élément en tête de liste
 */
async function listPush(key, value) {
    try {
        const client = getRedisClient();
        await client.lPush(key, JSON.stringify(value));
    } catch (err) {
        logger.error('Redis listPush échoué', { key, error: err.message });
    }
}

/**
 * Récupère les N derniers éléments
 */
async function listRange(key, start = 0, stop = 9) {
    try {
        const client = getRedisClient();
        const items = await client.lRange(key, start, stop);
        return items.map(item => JSON.parse(item));
    } catch (err) {
        logger.error('Redis listRange échoué', { key, error: err.message });
        return [];
    }
}

/**
 * ============================================
 * HASHES (objets)
 * ============================================
 */

/**
 * Stocke un objet dans un hash
 */
async function hashSet(key, field, value) {
    try {
        const client = getRedisClient();
        await client.hSet(key, field, JSON.stringify(value));
    } catch (err) {
        logger.error('Redis hashSet échoué', { key, field, error: err.message });
    }
}

/**
 * Récupère un champ d'un hash
 */
async function hashGet(key, field) {
    try {
        const client = getRedisClient();
        const value = await client.hGet(key, field);
        return value ? JSON.parse(value) : null;
    } catch (err) {
        logger.error('Redis hashGet échoué', { key, field, error: err.message });
        return null;
    }
}

/**
 * Récupère tous les champs d'un hash
 */
async function hashGetAll(key) {
    try {
        const client = getRedisClient();
        const hash = await client.hGetAll(key);
        const result = {};
        for (const [field, value] of Object.entries(hash)) {
            result[field] = JSON.parse(value);
        }
        return result;
    } catch (err) {
        logger.error('Redis hashGetAll échoué', { key, error: err.message });
        return {};
    }
}

module.exports = {
    // Cache
    cacheGet,
    cacheSet,
    cacheDel,
    cacheDelPattern,
    // Rate limiting
    rateLimitIncr,
    rateLimitCheck,
    // Incréments
    incr,
    incrWithTTL,
    // Locks
    lockAcquire,
    lockRelease,
    // Lists
    listPush,
    listRange,
    // Hashes
    hashSet,
    hashGet,
    hashGetAll,
};