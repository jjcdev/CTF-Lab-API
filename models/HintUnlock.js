const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');
const sequelize = getSequelize();
const HintUnlock = sequelize.define('HintUnlock', {
    id: { type: DataTypes.TEXT, primaryKey: true, defaultValue: () => generateId(PREFIXES.HINT) },
    hint_id: { type: DataTypes.TEXT, allowNull: false, references: { model: 'challenge_hints', key: 'id' } },
    team_id: { type: DataTypes.TEXT, allowNull: false, references: { model: 'teams', key: 'id' } },
    user_id: { type: DataTypes.TEXT, allowNull: false, references: { model: 'users', key: 'id' } },
    points_deducted: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
}, { tableName: 'hint_unlocks', updatedAt: false, indexes: [{ fields: ['team_id'] }, { unique: true, fields: ['hint_id', 'team_id'] }] });
module.exports = HintUnlock;
