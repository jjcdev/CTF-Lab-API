/**
 * ============================================
 * HELPERS REDIS — Bibliothèque d'utilitaires
 * ============================================
 * Fournit des wrappers autour du client Redis
 * pour le cache, le rate limiting, les verrous
 * distribués, les listes et les hashes.
 */

const { getRedisClient: getConfigRedisClient } = require('../config/redis');
const logger = require('./logger');

// On utilise directement le client de la config pour ces helpers
function getClient() {
    return getConfigRedisClient();
}

// ============================================
// CACHE
// ============================================

async function cacheGet(key) {
    try {
        const client = getClient();
        const value = await client.get(key);
        return value ? JSON.parse(value) : null;
    } catch (err) {
        logger.error('Redis cacheGet échoué', { key, error: err.message });
        return null;
    }
}

async function cacheSet(key, value, ttlSeconds) {
    try {
        const client = getClient();
        await client.setEx(key, ttlSeconds, JSON.stringify(value));
    } catch (err) {
        logger.error('Redis cacheSet échoué', { key, error: err.message });
    }
}

async function cacheDel(key) {
    try {
        const client = getClient();
        await client.del(key);
    } catch (err) {
        logger.error('Redis cacheDel échoué', { key, error: err.message });
    }
}

async function cacheDelPattern(pattern) {
    try {
        const client = getClient();
        const keys = [];
        for await (const key of client.scanIterator({ MATCH: pattern, COUNT: 100 })) {
            keys.push(key);
        }
        if (keys.length > 0) {
            await client.del(keys);
        }
    } catch (err) {
        logger.error('Redis cacheDelPattern échoué', { pattern, error: err.message });
    }
}

// ============================================
// RATE LIMITING
// ============================================

async function incrWithTTL(key, windowSeconds) {
    try {
        const client = getClient();
        const count = await client.incr(key);
        if (count === 1) {
            await client.expire(key, windowSeconds);
        }
        return count;
    } catch (err) {
        logger.error('Redis incrWithTTL échoué', { key, error: err.message });
        return 0;
    }
}

async function incr(key) {
    try {
        const client = getClient();
        return await client.incr(key);
    } catch (err) {
        logger.error('Redis incr échoué', { key, error: err.message });
        return 0;
    }
}

async function rateLimitCheck(key, maxRequests, windowSeconds) {
    const count = await incrWithTTL(key, windowSeconds);
    return count <= maxRequests;
}

// ============================================
// VERROUS DISTRIBUÉS (LOCKS)
// ============================================

async function lockAcquire(key, ttlSeconds = 10) {
    try {
        const client = getClient();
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

async function lockRelease(key) {
    try {
        const client = getClient();
        await client.del(key);
    } catch (err) {
        logger.error('Redis lockRelease échoué', { key, error: err.message });
    }
}

async function withLock(key, ttlSeconds, fn) {
    const acquired = await lockAcquire(key, ttlSeconds);
    if (!acquired) {
        logger.warn('Verrou non acquis', { key });
        return null;
    }
    try {
        return await fn();
    } finally {
        await lockRelease(key);
    }
}

// ============================================
// LISTES (QUEUES)
// ============================================

async function listPush(key, value) {
    try {
        const client = getClient();
        await client.lPush(key, JSON.stringify(value));
    } catch (err) {
        logger.error('Redis listPush échoué', { key, error: err.message });
    }
}

async function listRange(key, start = 0, stop = 9) {
    try {
        const client = getClient();
        const items = await client.lRange(key, start, stop);
        return items.map(item => {
            try {
                return JSON.parse(item);
            } catch {
                return item;
            }
        });
    } catch (err) {
        logger.error('Redis listRange échoué', { key, error: err.message });
        return [];
    }
}

async function listPop(key) {
    try {
        const client = getClient();
        const item = await client.rPop(key);
        return item ? JSON.parse(item) : null;
    } catch (err) {
        logger.error('Redis listPop échoué', { key, error: err.message });
        return null;
    }
}

// ============================================
// HASHES
// ============================================

async function hashSet(key, field, value) {
    try {
        const client = getClient();
        await client.hSet(key, field, JSON.stringify(value));
    } catch (err) {
        logger.error('Redis hashSet échoué', { key, field, error: err.message });
    }
}

async function hashGet(key, field) {
    try {
        const client = getClient();
        const value = await client.hGet(key, field);
        return value ? JSON.parse(value) : null;
    } catch (err) {
        logger.error('Redis hashGet échoué', { key, field, error: err.message });
        return null;
    }
}

async function hashGetAll(key) {
    try {
        const client = getClient();
        const hash = await client.hGetAll(key);
        const result = {};
        for (const [field, value] of Object.entries(hash)) {
            try {
                result[field] = JSON.parse(value);
            } catch {
                result[field] = value;
            }
        }
        return result;
    } catch (err) {
        logger.error('Redis hashGetAll échoué', { key, error: err.message });
        return {};
    }
}

async function hashDel(key, field) {
    try {
        const client = getClient();
        await client.hDel(key, field);
    } catch (err) {
        logger.error('Redis hashDel échoué', { key, field, error: err.message });
    }
}

// ============================================
// SETS
// ============================================

async function setAdd(key, ...members) {
    try {
        const client = getClient();
        await client.sAdd(key, members);
    } catch (err) {
        logger.error('Redis setAdd échoué', { key, error: err.message });
    }
}

async function setIsMember(key, member) {
    try {
        const client = getClient();
        return await client.sIsMember(key, member);
    } catch (err) {
        logger.error('Redis setIsMember échoué', { key, error: err.message });
        return false;
    }
}

async function setMembers(key) {
    try {
        const client = getClient();
        return await client.sMembers(key);
    } catch (err) {
        logger.error('Redis setMembers échoué', { key, error: err.message });
        return [];
    }
}

// ============================================
// UTILITAIRES GÉNÉRAUX
// ============================================

async function expire(key, seconds) {
    try {
        const client = getClient();
        await client.expire(key, seconds);
    } catch (err) {
        logger.error('Redis expire échoué', { key, error: err.message });
    }
}

async function exists(key) {
    try {
        const client = getClient();
        const result = await client.exists(key);
        return result === 1;
    } catch (err) {
        logger.error('Redis exists échoué', { key, error: err.message });
        return false;
    }
}

async function ttl(key) {
    try {
        const client = getClient();
        return await client.ttl(key);
    } catch (err) {
        logger.error('Redis ttl échoué', { key, error: err.message });
        return -2;
    }
}

// ============================================
// EXPORT (getRedisClient ajouté ici)
// ============================================
module.exports = {
    getRedisClient: getClient, // <-- C'est cette ligne qui manquait
    cacheGet,
    cacheSet,
    cacheDel,
    cacheDelPattern,
    incrWithTTL,
    incr,
    rateLimitCheck,
    lockAcquire,
    lockRelease,
    withLock,
    listPush,
    listRange,
    listPop,
    hashSet,
    hashGet,
    hashGetAll,
    hashDel,
    setAdd,
    setIsMember,
    setMembers,
    expire,
    exists,
    ttl,
};