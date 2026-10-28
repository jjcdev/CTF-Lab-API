const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');
const sequelize = getSequelize();
const AdminModification = sequelize.define('AdminModification', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    admin_user_id: { type: DataTypes.TEXT, allowNull: false, references: { model: 'users', key: 'id' } },
    action_type: { type: DataTypes.TEXT, allowNull: false },
    target_type: { type: DataTypes.TEXT, allowNull: false },
    target_id: { type: DataTypes.TEXT, allowNull: false },
    details_json: { type: DataTypes.TEXT, allowNull: true, get() { const raw = this.getDataValue('details_json'); return raw ? JSON.parse(raw) : null; }, set(v) { this.setDataValue('details_json', v ? JSON.stringify(v) : null); } },
    apply_mode: { type: DataTypes.ENUM('live_update', 'restart_challenge'), allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
}, { tableName: 'admin_modifications', updatedAt: false, indexes: [{ fields: ['admin_user_id'] }, { fields: ['target_type', 'target_id'] }, { fields: ['created_at'] }] });
module.exports = AdminModification;
