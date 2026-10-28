const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');
const sequelize = getSequelize();
const AuditLog = sequelize.define('AuditLog', {
    id: { type: DataTypes.TEXT, primaryKey: true, defaultValue: () => generateId(PREFIXES.AUDIT_LOG) },
    actor_id: { type: DataTypes.TEXT, allowNull: false, references: { model: 'users', key: 'id' } },
    action: { type: DataTypes.TEXT, allowNull: false },
    target_type: { type: DataTypes.TEXT, allowNull: true },
    target_id: { type: DataTypes.TEXT, allowNull: true },
    ip_address: { type: DataTypes.TEXT, allowNull: true },
    user_agent: { type: DataTypes.TEXT, allowNull: true },
    details_json: { type: DataTypes.TEXT, allowNull: true, get() { const raw = this.getDataValue('details_json'); return raw ? JSON.parse(raw) : null; }, set(v) { this.setDataValue('details_json', v ? JSON.stringify(v) : null); } },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
}, { tableName: 'audit_logs', updatedAt: false, indexes: [{ fields: ['actor_id'] }, { fields: ['action'] }, { fields: ['target_type', 'target_id'] }, { fields: ['created_at'] }] });
module.exports = AuditLog;
