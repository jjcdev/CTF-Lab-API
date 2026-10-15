const logger = require('../lib/logger');
const migrations = require('./migrations');

/**
 * Exécute toutes les migrations en attente
 * Retourne le nombre de migrations appliquées
 */
function runMigrations(db) {
    // Création de la table de suivi des migrations
    db.exec(`
        CREATE TABLE IF NOT EXISTS _migrations (
            version INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
    `);

    const applied = db.prepare('SELECT version FROM _migrations ORDER BY version').all();
    const appliedVersions = new Set(applied.map(m => m.version));

    let count = 0;

    for (const migration of migrations) {
        if (appliedVersions.has(migration.version)) {
            continue;
        }

        logger.info(`Migration ${migration.version}: ${migration.name}...`);

        try {
            const transaction = db.transaction(() => {
                migration.up(db);
                db.prepare('INSERT INTO _migrations (version, name) VALUES (?, ?)')
                    .run(migration.version, migration.name);
            });

            transaction();
            count++;
            logger.info(`  ✓ Migration ${migration.version} appliquée`);
        } catch (err) {
            logger.error(`  ✗ Échec migration ${migration.version}`, { error: err.message });
            throw err;
        }
    }

    return { applied: count };
}

/**
 * Rollback de la dernière migration (pour dev uniquement)
 */
function rollbackLastMigration(db) {
    const last = db.prepare('SELECT * FROM _migrations ORDER BY version DESC LIMIT 1').get();
    if (!last) {
        logger.warn('Aucune migration à rollback');
        return false;
    }

    const migration = migrations.find(m => m.version === last.version);
    if (!migration || !migration.down) {
        logger.warn(`Pas de fonction down pour migration ${last.version}`);
        return false;
    }

    logger.info(`Rollback migration ${last.version}: ${last.name}...`);

    const transaction = db.transaction(() => {
        migration.down(db);
        db.prepare('DELETE FROM _migrations WHERE version = ?').run(last.version);
    });

    transaction();
    logger.info(`  ✓ Rollback migration ${last.version} effectué`);
    return true;
}

module.exports = { runMigrations, rollbackLastMigration };