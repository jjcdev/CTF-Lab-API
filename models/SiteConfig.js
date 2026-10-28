const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');
const sequelize = getSequelize();
const SiteConfig = sequelize.define('SiteConfig', {
    id: { type: DataTypes.TEXT, primaryKey: true, defaultValue: () => generateId(PREFIXES.SITE) },
    site_id: { type: DataTypes.TEXT, allowNull: false, unique: true, references: { model: 'sites', key: 'id' } },
    title: { type: DataTypes.TEXT, allowNull: true },
    meta_description: { type: DataTypes.TEXT, allowNull: true },
    custom_head: { type: DataTypes.TEXT, allowNull: true },
    body_content: { type: DataTypes.TEXT, allowNull: true },
    custom_css: { type: DataTypes.TEXT, allowNull: true },
    custom_js: { type: DataTypes.TEXT, allowNull: true },
    robots_txt: { type: DataTypes.TEXT, allowNull: true, defaultValue: 'User-agent: *\nDisallow: /' },
    readme_md: { type: DataTypes.TEXT, allowNull: true },
    extra_json: { type: DataTypes.TEXT, allowNull: true, get() { const raw = this.getDataValue('extra_json'); return raw ? JSON.parse(raw) : null; }, set(v) { this.setDataValue('extra_json', v ? JSON.stringify(v) : null); } },
    variables_json: { type: DataTypes.TEXT, allowNull: true, get() { const raw = this.getDataValue('variables_json'); return raw ? JSON.parse(raw) : null; }, set(v) { this.setDataValue('variables_json', v ? JSON.stringify(v) : null); } }
}, { tableName: 'site_configs', updatedAt: false });
module.exports = SiteConfig;
