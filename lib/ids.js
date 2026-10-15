const { randomBytes } = require('crypto');

/**
 * Génère un ID opaque au format "prefix-xxxxxx"
 * Utilise 6 bytes aléatoires encodés en base64url (8 caractères)
 * Exemples: u-a1b2c3d4, team-x9y8z7w6, chal-q1w2e3r4
 */
function generateId(prefix) {
    const random = randomBytes(6).toString('base64url');
    return `${prefix}-${random}`;
}

/**
 * Préfixes standards du système
 */
const PREFIXES = {
    USER: 'u',
    TEAM: 'team',
    CHALLENGE: 'chal',
    HINT: 'h',
    SUBMISSION: 'sub',
    NOTIFICATION: 'notif',
    SYSTEM_MESSAGE: 'msg',
    JOIN_REQUEST: 'req',
    INVITATION: 'inv',
    ACTIVITY: 'act',
    SECURITY_LOG: 'slog',
    AUDIT_LOG: 'aud',
    BANNED_MAC: 'ban',
    REFRESH_TOKEN: 'rt',
    SITE: 'site',
    SITE_DEPLOYMENT: 'deploy',
    SITE_FILE: 'file',
    SITE_TEMPLATE: 'tpl',
    FLAG_TOKEN: 'ftok',
    DYNAMIC_FLAG: 'dflag',
    ATTACHMENT: 'att',
    CHALLENGE_FILE: 'cfile',
    TEAM_SNAPSHOT: 'snap',
};

/**
 * Factory pour chaque type d'ID
 */
const idGenerators = {};
Object.entries(PREFIXES).forEach(([key, prefix]) => {
    idGenerators[key] = () => generateId(prefix);
});

module.exports = {
    generateId,
    PREFIXES,
    ...idGenerators,
};