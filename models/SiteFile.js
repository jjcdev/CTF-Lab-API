const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');
const sequelize = getSequelize();
const SiteFile = sequelize.define('SiteFile', {
    id: { type: DataTypes.TEXT, primaryKey: true, defaultValue: () => generateId(PREFIXES.SITE_FILE) },
    site_id: { type: DataTypes.TEXT, allowNull: false, references: { model: 'sites', key: 'id' } },
    path: { type: DataTypes.TEXT, allowNull: false },
    content: { type: DataTypes.BLOB, allowNull: false },
    mime_type: { type: DataTypes.TEXT, allowNull: false },
    size_bytes: { type: DataTypes.INTEGER, allowNull: false },
    sha256: { type: DataTypes.TEXT, allowNull: false }
}, { tableName: 'site_files', updatedAt: false, indexes: [{ fields: ['site_id'] }, { unique: true, fields: ['site_id', 'path'] }] });
module.exports = SiteFile;
