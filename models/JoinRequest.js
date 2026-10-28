const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');
const sequelize = getSequelize();
const JoinRequest = sequelize.define('JoinRequest', {
    id: { type: DataTypes.TEXT, primaryKey: true, defaultValue: () => generateId(PREFIXES.JOIN_REQUEST) },
    team_id: { type: DataTypes.TEXT, allowNull: false, references: { model: 'teams', key: 'id' } },
    requester_id: { type: DataTypes.TEXT, allowNull: false, references: { model: 'users', key: 'id' } },
    message: { type: DataTypes.TEXT, allowNull: true },
    status: { type: DataTypes.ENUM('pending', 'approved', 'rejected', 'cancelled', 'expired'), allowNull: false, defaultValue: 'pending' },
    decided_by: { type: DataTypes.TEXT, allowNull: true, references: { model: 'users', key: 'id' } },
    decision_reason: { type: DataTypes.TEXT, allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    expires_at: { type: DataTypes.DATE, allowNull: false },
    decided_at: { type: DataTypes.DATE, allowNull: true }
}, { tableName: 'join_requests', updatedAt: false, indexes: [{ fields: ['team_id'] }, { fields: ['requester_id'] }, { fields: ['status'] }, { fields: ['expires_at'] }] });
module.exports = JoinRequest;
