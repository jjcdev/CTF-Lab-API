const winston = require('winston');
const path = require('path');
const fs = require('fs');
const config = require('../config');

// Création du dossier logs
if (!fs.existsSync(config.logs.dir)) {
    fs.mkdirSync(config.logs.dir, { recursive: true });
}

const logFormat = winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss.SSS' }),
    winston.format.errors({ stack: true }),
    winston.format.splat()
);

const consoleFormat = winston.format.combine(
    logFormat,
    winston.format.colorize(),
    winston.format.printf(({ timestamp, level, message, ...meta }) => {
        const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
        return `[${timestamp}] ${level}: ${message}${metaStr}`;
    })
);

const fileFormat = winston.format.combine(
    logFormat,
    winston.format.json()
);

const logger = winston.createLogger({
    level: config.logs.level,
    levels: winston.config.npm.levels,
    transports: [
        // Console
        new winston.transports.Console({
            format: consoleFormat,
        }),
        // Tous les logs
        new winston.transports.File({
            filename: path.join(config.logs.dir, 'combined.log'),
            format: fileFormat,
            maxsize: 10 * 1024 * 1024, // 10 MB
            maxFiles: 10,
            tailable: true,
        }),
        // Erreurs uniquement
        new winston.transports.File({
            filename: path.join(config.logs.dir, 'error.log'),
            level: 'error',
            format: fileFormat,
            maxsize: 10 * 1024 * 1024,
            maxFiles: 5,
            tailable: true,
        }),
        // Sécurité (auth, admin, etc.)
        new winston.transports.File({
            filename: path.join(config.logs.dir, 'security.log'),
            format: fileFormat,
            maxsize: 10 * 1024 * 1024,
            maxFiles: 5,
            tailable: true,
        }),
    ],
    // Filtre pour security.log
    exceptionHandlers: [
        new winston.transports.File({
            filename: path.join(config.logs.dir, 'exceptions.log'),
        }),
    ],
});

// Filtre custom pour security.log
logger.add(new winston.transports.File({
    filename: path.join(config.logs.dir, 'security.log'),
    format: fileFormat,
    maxsize: 10 * 1024 * 1024,
    maxFiles: 5,
    filter: (info) => info.category === 'security',
}));

// Helpers
logger.security = (message, meta = {}) => {
    logger.warn(message, { ...meta, category: 'security' });
};

logger.audit = (message, meta = {}) => {
    logger.info(message, { ...meta, category: 'audit' });
};

module.exports = logger;