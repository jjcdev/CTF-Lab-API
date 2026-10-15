const logger = require('./logger');

/**
 * Synchronise le schéma de la BDD avec les modèles déclarés
 * @param {Database} db - Instance better-sqlite3
 * @param {Array} models - Liste des modèles à synchroniser
 * @param {boolean} force - Force la resync même si versions identiques
 * @returns {Object} Résultat de la synchronisation
 */
function syncSchema(db, models, force = false) {
    // Création de la table de suivi des versions
    db.exec(`
        CREATE TABLE IF NOT EXISTS _schema_versions (
            model_name TEXT PRIMARY KEY,
            version INTEGER NOT NULL,
            synced_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
    `);

    const results = {
        synced: [],
        skipped: [],
        errors: [],
    };

    for (const model of models) {
        try {
            const currentVersion = db
                .prepare('SELECT version FROM _schema_versions WHERE model_name = ?')
                .get(model.name);

            // Si version identique et pas de force, on skip
            if (!force && currentVersion && currentVersion.version === model.version) {
                results.skipped.push(model.name);
                continue;
            }

            logger.info(`Sync modèle ${model.name} (v${model.version})...`);

            // Exécution de la migration dans une transaction
            const transaction = db.transaction(() => {
                model.migrate(db);

                // Mise à jour de la version
                db.prepare(`
                    INSERT OR REPLACE INTO _schema_versions (model_name, version, synced_at)
                    VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                `).run(model.name, model.version);
            });

            transaction();
            results.synced.push({ name: model.name, version: model.version });
            logger.info(`  ✓ ${model.name} synchronisé`);

        } catch (err) {
            logger.error(`  ✗ Échec sync ${model.name}`, { error: err.message });
            results.errors.push({ name: model.name, error: err.message });
        }
    }

    return results;
}

/**
 * Vérifie l'état de synchronisation sans appliquer
 */
function checkSchemaStatus(db, models) {
    const status = [];

    for (const model of models) {
        const currentVersion = db
            .prepare('SELECT version FROM _schema_versions WHERE model_name = ?')
            .get(model.name);

        status.push({
            name: model.name,
            currentVersion: currentVersion?.version || 0,
            expectedVersion: model.version,
            needsSync: !currentVersion || currentVersion.version < model.version,
        });
    }

    return status;
}

module.exports = { syncSchema, checkSchemaStatus };