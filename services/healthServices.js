const { execSync } = require('child_process');
const { checkDatabaseHealth } = require('../config/database');
const { checkRedisHealth } = require('../config/redis');
const logger = require('../lib/logger');

/**
 * Vérifie l'état complet de tous les services
 */
async function checkAllServices() {
    const services = {
        database: await checkDatabaseHealth(),
        redis: await checkRedisHealth(),
        docker: await checkDockerHealth(),
        websocket: await checkWebSocketHealth(),
        scoreboard: await checkScoreboardHealth(),
    };

    const allUp = Object.values(services).every(s => s === 'up');
    const status = allUp ? 'operational' : 'degraded';

    return { status, services };
}

/**
 * Vérifie Docker
 */
async function checkDockerHealth() {
    try {
        execSync('docker info', { stdio: 'ignore', timeout: 5000 });
        return 'up';
    } catch (err) {
        logger.warn('Docker indisponible', { error: err.message });
        return 'down';
    }
}

/**
 * Vérifie WebSocket (Redis pub/sub)
 */
async function checkWebSocketHealth() {
    try {
        const { getRedisClient } = require('../config/redis');
        const redis = getRedisClient();
        await redis.ping();
        return 'up';
    } catch (err) {
        return 'down';
    }
}

/**
 * Vérifie le scoreboard (cache Redis)
 */
async function checkScoreboardHealth() {
    try {
        const { cacheGet } = require('../lib/redis');
        // Tenter de lire le cache (peu importe le résultat)
        await cacheGet('scoreboard:health:check');
        return 'up';
    } catch (err) {
        return 'down';
    }
}

module.exports = {
    checkAllServices,
};


// Remplacer le health check existant
