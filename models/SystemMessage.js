const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');
const sequelize = getSequelize();
const SystemMessage = sequelize.define('SystemMessage', {
    id: { type: DataTypes.TEXT, primaryKey: true, defaultValue: () => generateId(PREFIXES.SYSTEM_MESSAGE) },
    title: { type: DataTypes.TEXT, allowNull: false },
    message: { type: DataTypes.TEXT, allowNull: false },
    severity: { type: DataTypes.ENUM('info', 'warning', 'error', 'success'), allowNull: false, defaultValue: 'info' },
    display_type: { type: DataTypes.ENUM('toast', 'banner', 'modal'), allowNull: false, defaultValue: 'toast' },
    is_dismissible: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    target_audience: { type: DataTypes.TEXT, allowNull: false, defaultValue: 'all' },
    created_by: { type: DataTypes.TEXT, allowNull: false, references: { model: 'users', key: 'id' } },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
}, { tableName: 'system_messages', updatedAt: false, indexes: [{ fields: ['created_at'] }] });
module.exports = SystemMessage;
