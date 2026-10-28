const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');
const sequelize = getSequelize();
const SiteTemplate = sequelize.define('SiteTemplate', {
    id: { type: DataTypes.TEXT, primaryKey: true, defaultValue: () => generateId(PREFIXES.SITE_TEMPLATE) },
    name: { type: DataTypes.TEXT, allowNull: false },
    description: { type: DataTypes.TEXT, allowNull: true },
    category: { type: DataTypes.TEXT, allowNull: true },
    html_template: { type: DataTypes.TEXT, allowNull: false },
    css_template: { type: DataTypes.TEXT, allowNull: true },
    js_template: { type: DataTypes.TEXT, allowNull: true },
    variables_schema_json: { type: DataTypes.TEXT, allowNull: true, get() { const raw = this.getDataValue('variables_schema_json'); return raw ? JSON.parse(raw) : null; }, set(v) { this.setDataValue('variables_schema_json', v ? JSON.stringify(v) : null); } },
    is_system: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false }
}, { tableName: 'site_templates', indexes: [{ fields: ['category'] }] });
module.exports = SiteTemplate;
