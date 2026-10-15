const { Sequelize } = require('sequelize');
const path = require('path');
const fs = require('fs');
const config = require('./index');
const logger = require('../lib/logger');

let sequelize = null;

/**
 * Initialise la connexion Sequelize
 */
function initDatabase() {
    if (sequelize) return sequelize;

    if (!fs.existsSync(config.paths.data)) {
        fs.mkdirSync(config.paths.data, { recursive: true });
    }

    const dbPath = path.resolve(config.paths.root, config.db.path);
    logger.info(`Connexion Sequelize SQLite: ${dbPath}`);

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
        dialectOptions: {
            // Optimisations SQLite
        },
    });

    return sequelize;
}

/**
 * Synchronise tous les modèles avec la BDD
 */
async function syncDatabase(force = false) {
    if (!sequelize) {
        throw new Error('Sequelize non initialisé');
    }

    try {
        logger.info('Synchronisation du schéma avec Sequelize...');
        
        // Import des modèles (déclenche les associations)
        const models = require('../models');
        
        // Sync avec alter: true pour ajouter/modifier les colonnes sans perdre les données
        await sequelize.sync({ 
            alter: force, 
            logging: (msg) => logger.debug(msg) 
        });
        
        logger.info('✓ Schéma synchronisé');
        
        // Seed initial si BDD vide
        const userCount = await models.User.count();
        if (userCount === 0) {
            logger.info('BDD vide — exécution du seed initial');
            await seedInitialData(models);
        }
        
        return true;
    } catch (err) {
        logger.error('Échec synchronisation schéma', { error: err.message });
        throw err;
    }
}

/**
 * Seed initial
 */
async function seedInitialData(models) {
    const bcrypt = require('bcrypt');
    const { generateId, PREFIXES } = require('../lib/ids');
    
    // Admin par défaut
    const adminId = generateId(PREFIXES.USER);
    const passwordHash = bcrypt.hashSync(config.admin.password, config.security.bcryptRounds);

    await models.User.create({
        id: adminId,
        username: config.admin.username,
        full_name: 'Administrateur CTF',
        email: config.admin.email,
        password_hash: passwordHash,
        role: 'admin',
        must_change_password: true,
    });

    logger.info(`✓ Admin créé: ${config.admin.username}`);

    // Settings par défaut
    const defaults = [
        { key: 'ctf_state', value: 'paused', type: 'string', description: 'État du CTF' },
        { key: 'scoreboard_frozen', value: 'false', type: 'boolean', description: 'Scoreboard gelé' },
        { key: 'max_members_per_team', value: '4', type: 'number', description: 'Max membres par équipe' },
        { key: 'rate_limit_seconds', value: '15', type: 'number', description: 'Délai entre soumissions' },
        { key: 'registration_open', value: 'true', type: 'boolean', description: 'Inscriptions ouvertes' },
    ];

    for (const setting of defaults) {
        await models.Setting.findOrCreate({
            where: { key: setting.key },
            defaults: setting,
        });
    }

    logger.info(`✓ ${defaults.length} paramètres initialisés`);
}

/**
 * Récupère l'instance Sequelize
 */
function getSequelize() {
    if (!sequelize) {
        throw new Error('Sequelize non initialisé');
    }
    return sequelize;
}

/**
 * Ferme la connexion
 */
async function closeDatabase() {
    if (sequelize) {
        await sequelize.close();
        sequelize = null;
        logger.info('Connexion Sequelize fermée');
    }
}

/**
 * Vérifie l'état de la BDD
 */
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

module.exports = {
    initDatabase,
    syncDatabase,
    getSequelize,
    closeDatabase,
    checkDatabaseHealth,
};