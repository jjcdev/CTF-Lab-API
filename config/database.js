const { Sequelize } = require('sequelize');
const path = require('path');
const fs = require('fs');
const config = require('./index');
const logger = require('../lib/logger');

let sequelize = null;

function initDatabase() {
    if (sequelize) return sequelize;

    if (!fs.existsSync(config.paths.data)) {
        fs.mkdirSync(config.paths.data, { recursive: true });
    }

    const dbPath = path.resolve(config.paths.root, config.db.path);
    logger.info(`Connexion SQLite: ${dbPath}`);

    sequelize = new Sequelize({
        dialect: 'sqlite',
        storage: dbPath,
        logging: (msg) => logger.debug(msg),
        define: {
            timestamps: true,
            underscored: true,
            createdAt: 'created_at',
            updatedAt: 'updated_at',
        },
        pool: {
            max: 5,
            min: 0,
            acquire: 30000,
            idle: 10000,
        },
    });

    return sequelize;
}

async function syncDatabase(force = false) {
    if (!sequelize) throw new Error('Sequelize non initialisé');

    try {
        logger.info('Synchronisation du schéma avec Sequelize...');
        require('../models'); // Charge les modèles et associations
        
        await sequelize.sync({ alter: force, logging: (msg) => logger.debug(msg) });
        logger.info('✓ Schéma synchronisé');

        const { User, Setting } = require('../models');
        const userCount = await User.count();
        if (userCount === 0) {
            logger.info('BDD vide — exécution du seed initial');
            await seedInitialData();
        }
        return true;
    } catch (err) {
        logger.error('Échec synchronisation schéma', { error: err.message });
        throw err;
    }
}

async function seedInitialData() {
    const bcrypt = require('bcrypt');
    const { generateId, PREFIXES } = require('../lib/ids');
    const { User, Setting } = require('../models');

    const adminId = generateId(PREFIXES.USER);
    const passwordHash = await bcrypt.hash(config.admin.password, config.security.bcryptRounds);

    await User.create({
        id: adminId,
        username: config.admin.username,
        full_name: 'Administrateur CTF',
        email: config.admin.email,
        password_hash: passwordHash,
        role: 'admin',
        must_change_password: false,
    });
    logger.info(`✓ Admin créé: ${config.admin.username}`);

    const defaults = [
        { key: 'platformName', value: 'CTF-AirGapped', type: 'string', description: 'Nom de la plateforme' },
        { key: 'ctfState', value: config.ctf.defaultState, type: 'string', description: 'État du CTF' },
        { key: 'scoreboardFrozen', value: 'false', type: 'boolean', description: 'Scoreboard gelé' },
        { key: 'maxMembersPerTeam', value: String(config.ctf.defaultMaxMembersPerTeam), type: 'number', description: 'Max membres par équipe' },
        { key: 'rateLimitSeconds', value: String(config.ctf.defaultRateLimitSeconds), type: 'number', description: 'Délai entre soumissions' },
        { key: 'registrationOpen', value: 'true', type: 'boolean', description: 'Inscriptions ouvertes' },
    ];

    for (const setting of defaults) {
        await Setting.findOrCreate({ where: { key: setting.key }, defaults: setting });
    }
    logger.info(`✓ ${defaults.length} paramètres initialisés`);
}

function getSequelize() {
    if (!sequelize) throw new Error('Sequelize non initialisé');
    return sequelize;
}

async function closeDatabase() {
    if (sequelize) {
        await sequelize.close();
        sequelize = null;
        logger.info('Connexion SQLite fermée');
    }
}

async function checkDatabaseHealth() {
    try {
        const seq = getSequelize();
        await seq.authenticate();
        return 'up';
    } catch (err) {
        logger.error('Health check BDD échoué', { error: err.message });
        return 'down';
    }
}

module.exports = { initDatabase, syncDatabase, getSequelize, closeDatabase, checkDatabaseHealth };