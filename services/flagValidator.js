const crypto = require('crypto');
const models = require('../models');
const logger = require('../lib/logger');
const { cacheGet, cacheSet } = require('../lib/redis');

function normalizeFlag(flag) {
    if (typeof flag !== 'string') return '';
    return flag.trim().replace(/\s+/g, ' ');
}

async function validateFlag(challenge, submittedFlag, teamId) {
    const normalized = normalizeFlag(submittedFlag);
    const flagConfig = challenge.flag_config_json || {};
    const flagType = flagConfig.type || 'static';

    if (flagType === 'static') {
        const expected = flagConfig.value || '';
        const caseSensitive = flagConfig.caseSensitive !== false;

        const isValid = caseSensitive
            ? normalized === normalizeFlag(expected)
            : normalized.toLowerCase() === normalizeFlag(expected).toLowerCase();

        return { isValid, flagType: 'static' };
    }

    if (flagType === 'regex') {
        try {
            const pattern = flagConfig.pattern || '';
            const flags = flagConfig.regexFlags || '';
            const regex = new RegExp(`^${pattern}$`, flags);
            const isValid = regex.test(normalized);
            return { isValid, flagType: 'regex' };
        } catch (err) {
            logger.error('Regex flag invalide', { error: err.message, challengeId: challenge.id });
            return { isValid: false, flagType: 'regex' };
        }
    }

    if (flagType === 'dynamic') {
        const generator = flagConfig.generator || 'per_team';
        const template = flagConfig.template || 'CTF{%HASH8%}';
        const secret = flagConfig.secret || challenge.id;
        const caseSensitive = flagConfig.caseSensitive !== false;

        let expected;
        if (generator === 'per_team') {
            expected = generateDynamicFlag(template, { teamId, challengeId: challenge.id, secret });
        } else if (generator === 'global') {
            expected = generateDynamicFlag(template, { challengeId: challenge.id, secret });
        } else if (generator === 'time_rotating') {
            const period = Math.floor(Date.now() / (1000 * 60 * 60));
            expected = generateDynamicFlag(template, { challengeId: challenge.id, secret, period });
        } else {
            return { isValid: false, flagType: 'dynamic' };
        }

        const isValid = caseSensitive
            ? normalized === expected
            : normalized.toLowerCase() === expected.toLowerCase();

        return { isValid, flagType: 'dynamic' };
    }

    return { isValid: false, flagType: 'unknown' };
}

function generateDynamicFlag(template, variables) {
    let flag = template;
    const hashInput = Object.entries(variables)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `${k}=${v}`)
        .join('|');
    const fullHash = crypto.createHash('sha256').update(hashInput).digest('hex');

    const replacements = {
        '%HASH8%': fullHash.substring(0, 8),
        '%HASH16%': fullHash.substring(0, 16),
        '%HASH32%': fullHash.substring(0, 32),
        '%TEAM_SHORT%': (variables.teamId || '').replace('team-', ''),
        '%TEAM_ID%': variables.teamId || '',
        '%LEVEL%': String(variables.level || '1'),
        '%GEN%': String(variables.generation || '1'),
        '%PERIOD%': String(variables.period || '0'),
        '%CHALLENGE_ID%': variables.challengeId || ''
    };

    for (const [token, value] of Object.entries(replacements)) {
        flag = flag.split(token).join(value);
    }

    return flag;
}

async function getDynamicFlagForTeam(challengeId, teamId) {
    const cacheKey = `dflag:${challengeId}:${teamId}`;
    const cached = await cacheGet(cacheKey);
    if (cached) return cached;

    const challenge = await models.Challenge.findByPk(challengeId);
    if (!challenge) throw new Error('Challenge introuvable');

    const flagConfig = challenge.flag_config_json || {};
    if (flagConfig.type !== 'dynamic') throw new Error('Flag non dynamique');

    const generator = flagConfig.generator || 'per_team';
    const template = flagConfig.template || 'CTF{%HASH8%}';
    const secret = flagConfig.secret || challenge.id;

    let flag;
    if (generator === 'per_team') {
        flag = generateDynamicFlag(template, { teamId, challengeId, secret });
    } else if (generator === 'global') {
        flag = generateDynamicFlag(template, { challengeId, secret });
    } else {
        const period = Math.floor(Date.now() / (1000 * 60 * 60));
        flag = generateDynamicFlag(template, { challengeId, secret, period });
    }

    await cacheSet(cacheKey, flag, 300);
    return flag;
}

module.exports = { validateFlag, generateDynamicFlag, getDynamicFlagForTeam, normalizeFlag };