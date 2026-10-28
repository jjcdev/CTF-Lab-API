const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');
const sequelize = getSequelize();
const DynamicFlag = sequelize.define('DynamicFlag', {
    id: { type: DataTypes.TEXT, primaryKey: true, defaultValue: () => generateId(PREFIXES.DYNAMIC_FLAG) },
    challenge_id: { type: DataTypes.TEXT, allowNull: false, references: { model: 'challenges', key: 'id' } },
    team_id: { type: DataTypes.TEXT, allowNull: true, references: { model: 'teams', key: 'id' } },
    flag_value: { type: DataTypes.TEXT, allowNull: false },
    generation: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    generated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    expires_at: { type: DataTypes.DATE, allowNull: true },
    is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true }
}, { tableName: 'dynamic_flags', updatedAt: false, indexes: [{ fields: ['challenge_id'] }, { fields: ['team_id'] }, { fields: ['is_active'] }] });
module.exports = DynamicFlag;
