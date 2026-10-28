const { randomBytes } = require('crypto');

function generateId(prefix) {
    const random = randomBytes(6).toString('base64url');
    return `${prefix}-${random}`;
}

const PREFIXES = {
    USER: 'u',
    TEAM: 'team',
    TEAM_MEMBER: 'tm',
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
    REFRESH_FAMILY: 'fam',
    JWT: 'tok',
    SITE: 'site',
    SITE_DEPLOYMENT: 'deploy',
    SITE_FILE: 'file',
    SITE_TEMPLATE: 'tpl',
    FLAG_TOKEN: 'ftok',
    DYNAMIC_FLAG: 'dflag',
    ATTACHMENT: 'att',
    CHALLENGE_FILE: 'cfile',
    CHALLENGE_START: 'cstart',
    CHALLENGE_SUBMISSION: 'csub',
    SETTING: 'set',
};

const idGenerators = {};
Object.entries(PREFIXES).forEach(([key, prefix]) => {
    idGenerators[key] = () => generateId(prefix);
});

module.exports = { generateId, PREFIXES, ...idGenerators };