/**
 * ============================================
 * CONFIGURATION REDIS — Client & Health Check
 * ============================================
 * Gère la connexion au serveur Redis avec
 * reconnexion automatique et monitoring.
 */

const { createClient } = require('redis');
const config = require('./index');
const logger = require('../lib/logger'); // ✅ CORRIGÉ : était './logger'

let redisClient = null;
let isConnected = false;

/**
 * Initialise le client Redis
 */
async function initRedis() {
    if (redisClient) return redisClient;

    logger.info(`Connexion Redis: ${config.redis.url}`);

    redisClient = createClient({
        url: config.redis.url,
        socket: {
            reconnectStrategy: (retries) => {
                if (retries > 10) {
                    logger.error('Redis: max tentatives de reconnexion atteint');
                    return new Error('Max reconnection attempts reached');
                }
                logger.warn(`Redis: reconnexion tentative ${retries}...`);
                return Math.min(retries * 100, 3000);
            },
        },
    });

    // ============================================
    // ÉVÉNEMENTS
    // ============================================
    redisClient.on('connect', () => {
        logger.info('✓ Redis connecté');
        isConnected = true;
    });

    redisClient.on('ready', () => {
        logger.debug('Redis prêt');
    });

    redisClient.on('error', (err) => {
        logger.error('Erreur Redis', { error: err.message });
        isConnected = false;
    });

    redisClient.on('reconnecting', () => {
        logger.warn('Redis: reconnexion en cours...');
        isConnected = false;
    });

    redisClient.on('end', () => {
        logger.warn('Redis: connexion fermée');
        isConnected = false;
    });

    // Connexion
    try {
        await redisClient.connect();
        return redisClient;
    } catch (err) {
        logger.error('Échec connexion Redis', { error: err.message });
        throw err;
    }
}

/**
 * Récupère le client Redis
 */
function getRedisClient() {
    if (!redisClient || !isConnected) {
        throw new Error('Redis non initialisé ou déconnecté');
    }
    return redisClient;
}

/**
 * Ferme proprement la connexion
 */
async function closeRedis() {
    if (redisClient) {
        await redisClient.quit();
        redisClient = null;
        isConnected = false;
        logger.info('Connexion Redis fermée');
    }
}

/**
 * Vérifie l'état de Redis (pour /health)
 */
async function checkRedisHealth() {
    try {
        const client = getRedisClient();
        await client.ping();
        return 'up';
    } catch (err) {
        logger.error('Health check Redis échoué', { error: err.message });
        return 'down';
    }
}

module.exports = {
    initRedis,
    getRedisClient,
    closeRedis,
    checkRedisHealth,
};
