const fs = require('fs');
const path = require('path');

const { ValidationError } = require('../lib/errors');

const VALID_TYPES = ['string', 'number', 'boolean', 'html', 'enum'];

function validateManifest(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new Error('Le manifeste doit être un objet JSON');
    }

    if (!raw.name || typeof raw.name !== 'string' || !raw.name.trim()) {
        throw new Error('Champ "name" requis (string non vide)');
    }

    if (raw.entryPoint !== undefined && (typeof raw.entryPoint !== 'string' || !raw.entryPoint.trim())) {
        throw new Error('Champ "entryPoint" invalide');
    }

    if (raw.variables !== undefined && (typeof raw.variables !== 'object' || raw.variables === null || Array.isArray(raw.variables))) {
        throw new Error('Champ "variables" doit être un objet');
    }

    for (const [key, def] of Object.entries(raw.variables || {})) {
        if (!def || typeof def !== 'object' || Array.isArray(def)) {
            throw new Error(`Variable "${key}" invalide (doit être un objet)`);
        }
        if (def.type && !VALID_TYPES.includes(def.type)) {
            throw new Error(`Variable "${key}" : type "${def.type}" inconnu (autorisés: ${VALID_TYPES.join(', ')})`);
        }
        if (def.type === 'enum' && (!Array.isArray(def.options) || def.options.length === 0)) {
            throw new Error(`Variable "${key}" de type enum nécessite un tableau "options" non vide`);
        }
    }

    return {
        name: raw.name.trim(),
        description: typeof raw.description === 'string' ? raw.description : '',
        category: typeof raw.category === 'string' ? raw.category : 'general',
        version: typeof raw.version === 'string' ? raw.version : '1.0.0',
        entryPoint: (raw.entryPoint || 'index.html').trim(),
        variables: raw.variables || {},
    };
}

function loadManifest(templateId, templateDir) {
    const manifestPath = path.join(templateDir, 'template.config.json');
    if (!fs.existsSync(manifestPath)) {
        throw new Error(`template.config.json introuvable dans ${templateId}`);
    }

    let raw;
    try {
        raw = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
    } catch (err) {
        throw new Error(`JSON invalide pour ${templateId}: ${err.message}`);
    }

    try {
        return validateManifest(raw);
    } catch (err) {
        throw new ValidationError([{ field: 'template.config.json', message: `${templateId}: ${err.message}` }]);
    }
}

module.exports = { validateManifest, loadManifest, VALID_TYPES };