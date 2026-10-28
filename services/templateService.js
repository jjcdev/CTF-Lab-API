const fs = require('fs');
const path = require('path');

const config = require('../config');
const logger = require('../lib/logger');
const templateManifest = require('./templateManifest');
const { NotFoundError, ValidationError } = require('../lib/errors');

const TEMPLATES_ROOT = config.paths.templates;
const VALID_ID = /^[a-z0-9][a-z0-9_-]*$/i;

function ensureRoot() {
    if (!fs.existsSync(TEMPLATES_ROOT)) {
        fs.mkdirSync(TEMPLATES_ROOT, { recursive: true });
    }
}

function getTemplateDir(templateId) {
    if (!templateId || !VALID_ID.test(templateId)) {
        throw new ValidationError([{ field: 'templateId', message: 'Identifiant de template invalide' }]);
    }
    return path.join(TEMPLATES_ROOT, templateId);
}

function isSafeRelativePath(relPath) {
    if (!relPath || typeof relPath !== 'string') return false;
    if (relPath.startsWith('/')) return false;
    if (relPath.includes('..')) return false;
    if (relPath.includes('\0')) return false;
    if (relPath.length > 255) return false;
    return true;
}

function scanTemplates() {
    ensureRoot();
    const entries = fs.readdirSync(TEMPLATES_ROOT, { withFileTypes: true });
    const templates = [];

    for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        if (entry.name.startsWith('.') || entry.name.startsWith('_')) continue;
        if (!VALID_ID.test(entry.name)) continue;

        const templateDir = path.join(TEMPLATES_ROOT, entry.name);
        try {
            const manifest = templateManifest.loadManifest(entry.name, templateDir);
            const entryFile = path.join(templateDir, manifest.entryPoint);
            if (!fs.existsSync(entryFile)) {
                logger.warn(`Template ignoré (point d'entrée manquant): ${entry.name} → ${manifest.entryPoint}`);
                continue;
            }
            templates.push({ id: entry.name, ...manifest });
        } catch (err) {
            logger.warn(`Template ignoré (manifeste invalide): ${entry.name} — ${err.message}`);
        }
    }

    templates.sort((a, b) => a.id.localeCompare(b.id));
    return templates;
}

function listTemplates() {
    return scanTemplates();
}

function getTemplate(templateId) {
    const dir = getTemplateDir(templateId);
    if (!fs.existsSync(dir)) throw new NotFoundError('Template');
    const manifest = templateManifest.loadManifest(templateId, dir);

    const entryPath = path.join(dir, manifest.entryPoint);
    if (!fs.existsSync(entryPath)) {
        throw new NotFoundError(`Point d'entrée "${manifest.entryPoint}" introuvable`);
    }

    const files = listTemplateFiles(templateId);

    return {
        id: templateId,
        ...manifest,
        files,
        entryContent: fs.readFileSync(entryPath, 'utf-8'),
    };
}

function listTemplateFiles(templateId) {
    const dir = getTemplateDir(templateId);
    if (!fs.existsSync(dir)) throw new NotFoundError('Template');

    const result = [];
    function walk(currentDir, prefix) {
        const entries = fs.readdirSync(currentDir, { withFileTypes: true });
        for (const entry of entries) {
            const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
            if (entry.isDirectory()) {
                walk(path.join(currentDir, entry.name), relPath);
            } else if (entry.isFile()) {
                if (relPath === 'template.config.json') continue;
                const stat = fs.statSync(path.join(currentDir, entry.name));
                result.push({ path: relPath, sizeBytes: stat.size });
            }
        }
    }
    walk(dir, '');
    result.sort((a, b) => a.path.localeCompare(b.path));
    return result;
}

function readTemplateFile(templateId, relativePath) {
    if (!isSafeRelativePath(relativePath)) {
        throw new ValidationError([{ field: 'path', message: 'Chemin invalide' }]);
    }
    const dir = getTemplateDir(templateId);
    if (!fs.existsSync(dir)) throw new NotFoundError('Template');

    const fullPath = path.join(dir, relativePath);
    const realDir = fs.realpathSync(dir);
    const realFile = fs.realpathSync(fullPath);
    if (!realFile.startsWith(realDir + path.sep) && realFile !== realDir) {
        throw new ValidationError([{ field: 'path', message: 'Tentative de path traversal' }]);
    }

    if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
        throw new NotFoundError('Fichier template');
    }

    return {
        buffer: fs.readFileSync(fullPath),
        mtime: fs.statSync(fullPath).mtimeMs,
    };
}

function resolveEntryPoint(templateId, requestedPath) {
    const dir = getTemplateDir(templateId);
    if (!fs.existsSync(dir)) throw new NotFoundError('Template');
    const manifest = templateManifest.loadManifest(templateId, dir);

    let target = (requestedPath || '').replace(/^\/+/, '');
    if (!target) target = manifest.entryPoint;

    if (!isSafeRelativePath(target)) {
        throw new ValidationError([{ field: 'path', message: 'Chemin invalide' }]);
    }

    const fullPath = path.join(dir, target);
    if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
        return target;
    }

    // Fallback: si chemin sans extension, essayer .html
    if (!path.extname(target)) {
        const withHtml = `${target}.html`;
        const htmlPath = path.join(dir, withHtml);
        if (fs.existsSync(htmlPath) && fs.statSync(htmlPath).isFile()) {
            return withHtml;
        }
    }

    // Fallback SPA: retourner le point d'entrée
    return manifest.entryPoint;
}

function templateExists(templateId) {
    if (!templateId || !VALID_ID.test(templateId)) return false;
    const dir = path.join(TEMPLATES_ROOT, templateId);
    if (!fs.existsSync(dir)) return false;
    return fs.existsSync(path.join(dir, 'template.config.json'));
}

module.exports = {
    scanTemplates,
    listTemplates,
    getTemplate,
    listTemplateFiles,
    readTemplateFile,
    resolveEntryPoint,
    templateExists,
    isSafeRelativePath,
    getTemplateDir,
    TEMPLATES_ROOT,
};