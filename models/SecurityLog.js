const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');
const sequelize = getSequelize();
const SecurityLog = sequelize.define('SecurityLog', {
    id: { type: DataTypes.TEXT, primaryKey: true, defaultValue: () => generateId(PREFIXES.SECURITY_LOG) },
    type: { type: DataTypes.TEXT, allowNull: false },
    severity: { type: DataTypes.ENUM('low', 'medium', 'high', 'critical'), allowNull: false, defaultValue: 'medium' },
    team_id: { type: DataTypes.TEXT, allowNull: true, references: { model: 'teams', key: 'id' } },
    user_id: { type: DataTypes.TEXT, allowNull: true, references: { model: 'users', key: 'id' } },
    ip_address: { type: DataTypes.TEXT, allowNull: true },
    mac_address: { type: DataTypes.TEXT, allowNull: true },
    message: { type: DataTypes.TEXT, allowNull: false },
    metadata_json: { type: DataTypes.TEXT, allowNull: true, get() { const raw = this.getDataValue('metadata_json'); return raw ? JSON.parse(raw) : null; }, set(v) { this.setDataValue('metadata_json', v ? JSON.stringify(v) : null); } },
    resolved: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    resolved_at: { type: DataTypes.DATE, allowNull: true },
    resolved_by: { type: DataTypes.TEXT, allowNull: true, references: { model: 'users', key: 'id' } },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
}, { tableName: 'security_logs', updatedAt: false, indexes: [{ fields: ['type'] }, { fields: ['severity'] }, { fields: ['team_id'] }, { fields: ['created_at'] }, { fields: ['resolved'] }] });
module.exports = SecurityLog;
