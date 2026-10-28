const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');
const sequelize = getSequelize();
const BannedMac = sequelize.define('BannedMac', {
    id: { type: DataTypes.TEXT, primaryKey: true, defaultValue: () => generateId(PREFIXES.BANNED_MAC) },
    mac_address: { type: DataTypes.TEXT, allowNull: false, unique: true },
    reason: { type: DataTypes.TEXT, allowNull: true },
    banned_by: { type: DataTypes.TEXT, allowNull: false, references: { model: 'users', key: 'id' } },
    banned_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
}, { tableName: 'banned_macs', updatedAt: false, indexes: [{ fields: ['mac_address'] }] });
module.exports = BannedMac;
