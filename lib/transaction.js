const { getDatabase } = require('../config/database');
const logger = require('./logger');
const { SystemDatabaseError } = require('./errors');

/**
 * Exécute une fonction dans une transaction SQLite
 * Commit automatique si la fonction réussit, rollback si elle lève
 *
 * @example
 * const team = withTransaction((txDb) => {
 *     txDb.prepare('INSERT INTO teams ...').run(...);
 *     txDb.prepare('INSERT INTO team_members ...').run(...);
 *     return txDb.prepare('SELECT * FROM teams WHERE id = ?').get(id);
 * });
 */
function withTransaction(fn) {
    const db = getDatabase();
    const transaction = db.transaction((...args) => {
        try {
            return fn(db, ...args);
        } catch (err) {
            logger.error('Transaction échouée — rollback', {
                error: err.message,
                code: err.code,
            });
            throw err;
        }
    });

    try {
        return transaction();
    } catch (err) {
        // Si c'est déjà une AppError, on la propage
        if (err.statusCode) throw err;
        // Sinon on wrap en erreur système
        throw new SystemDatabaseError(err.message);
    }
}

/**
 * Version asynchrone (pour les cas avec I/O externe dans la transaction)
 * Attention : la transaction SQLite reste synchrone, mais permet d'attendre
 * des promesses avant de committer.
 */
async function withTransactionAsync(fn) {
    const db = getDatabase();

    // Début manuel de la transaction
    db.exec('BEGIN');

    try {
        const result = await fn(db);
        db.exec('COMMIT');
        return result;
    } catch (err) {
        db.exec('ROLLBACK');
        logger.error('Transaction async échouée — rollback', {
            error: err.message,
        });
        if (err.statusCode) throw err;
        throw new SystemDatabaseError(err.message);
    }
}

/**
 * Exécute plusieurs requêtes en batch (plus rapide qu'une boucle)
 */
function batchInsert(table, columns, rows) {
    const db = getDatabase();
    const placeholders = columns.map(() => '?').join(', ');
    const sql = `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`;
    const stmt = db.prepare(sql);

    const insertMany = db.transaction((items) => {
        for (const item of items) {
            stmt.run(...columns.map(col => item[col]));
        }
    });

    return insertMany(rows);
}

module.exports = {
    withTransaction,
    withTransactionAsync,
    batchInsert,
};