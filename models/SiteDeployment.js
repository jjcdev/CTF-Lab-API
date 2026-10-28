const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');
const sequelize = getSequelize();
const SiteDeployment = sequelize.define('SiteDeployment', {
    id: { type: DataTypes.TEXT, primaryKey: true, defaultValue: () => generateId(PREFIXES.SITE_DEPLOYMENT) },
    site_id: { type: DataTypes.TEXT, allowNull: false, references: { model: 'sites', key: 'id' } },
    network_id: { type: DataTypes.TEXT, allowNull: false },
    domain: { type: DataTypes.TEXT, allowNull: false },
    deployed: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    config_override_json: { type: DataTypes.TEXT, allowNull: true, get() { const raw = this.getDataValue('config_override_json'); return raw ? JSON.parse(raw) : null; }, set(v) { this.setDataValue('config_override_json', v ? JSON.stringify(v) : null); } },
    deployed_at: { type: DataTypes.DATE, allowNull: true }
}, { tableName: 'site_deployments', indexes: [{ fields: ['site_id'] }, { fields: ['network_id'] }, { fields: ['deployed'] }, { unique: true, fields: ['site_id', 'network_id'] }] });
module.exports = SiteDeployment;
