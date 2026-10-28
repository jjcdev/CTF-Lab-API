const path = require('path');
const mime = require('mime-types');

const logger = require('../lib/logger');
const templateService = require('./templateService');
const templateManifest = require('./templateManifest');
const { NotFoundError } = require('../lib/errors');

const TEXT_MIMES = new Set([
    'application/json',
    'application/javascript',
    'application/xml',
    'application/xhtml+xml',
    'image/svg+xml',
]);

function isTextMime(mimeType) {
    if (!mimeType) return false;
    if (mimeType.startsWith('text/')) return true;
    return TEXT_MIMES.has(mimeType);
}

function getMimeType(relPath) {
    return mime.lookup(relPath) || 'application/octet-stream';
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function substitute(content, variables) {
    content = content.replace(/\{\{\{(\w+)\}\}\}/g, (_, key) => {
        return variables[key] !== undefined && variables[key] !== null ? String(variables[key]) : '';
    });
    content = content.replace(/\{\{(\w+)\}\}/g, (_, key) => {
        return variables[key] !== undefined && variables[key] !== null ? escapeHtml(String(variables[key])) : '';
    });
    return content;
}

function mergeVariables(manifest, overrides) {
    const result = {};
    for (const [key, def] of Object.entries(manifest.variables || {})) {
        result[key] = def.default !== undefined ? def.default : '';
    }
    if (overrides && typeof overrides === 'object') {
        for (const [key, value] of Object.entries(overrides)) {
            result[key] = value;
        }
    }
    return result;
}

function renderFile(templateId, relativePath, variables) {
    const dir = templateService.getTemplateDir(templateId);
    const manifest = templateManifest.loadManifest(templateId, dir);

    const resolvedPath = templateService.resolveEntryPoint(templateId, relativePath);
    const file = templateService.readTemplateFile(templateId, resolvedPath);

    const mimeType = getMimeType(resolvedPath);
    const merged = mergeVariables(manifest, variables);

    if (isTextMime(mimeType)) {
        const text = file.buffer.toString('utf-8');
        const rendered = substitute(text, merged);
        return {
            buffer: Buffer.from(rendered, 'utf-8'),
            mimeType,
            path: resolvedPath,
        };
    }

    return {
        buffer: file.buffer,
        mimeType,
        path: resolvedPath,
    };
}

function renderEntry(templateId, variables) {
    const dir = templateService.getTemplateDir(templateId);
    const manifest = templateManifest.loadManifest(templateId, dir);
    return renderFile(templateId, manifest.entryPoint, variables);
}

function listRenderableFiles(templateId, variables) {
    const dir = templateService.getTemplateDir(templateId);
    if (!require('fs').existsSync(dir)) throw new NotFoundError('Template');
    const manifest = templateManifest.loadManifest(templateId, dir);
    const merged = mergeVariables(manifest, variables);

    const files = templateService.listTemplateFiles(templateId);
    const result = [];
    for (const f of files) {
        try {
            const file = templateService.readTemplateFile(templateId, f.path);
            const mimeType = getMimeType(f.path);
            if (isTextMime(mimeType)) {
                const text = file.buffer.toString('utf-8');
                const rendered = substitute(text, merged);
                result.push({ path: f.path, buffer: Buffer.from(rendered, 'utf-8'), mimeType });
            } else {
                result.push({ path: f.path, buffer: file.buffer, mimeType });
            }
        } catch (err) {
            logger.warn(`Échec rendu fichier ${f.path} de ${templateId}`, { error: err.message });
        }
    }
    return result;
}

module.exports = {
    renderFile,
    renderEntry,
    listRenderableFiles,
    substitute,
    mergeVariables,
    isTextMime,
    getMimeType,
    escapeHtml,
};