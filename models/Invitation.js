const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');
const sequelize = getSequelize();
const Invitation = sequelize.define('Invitation', {
    id: { type: DataTypes.TEXT, primaryKey: true, defaultValue: () => generateId(PREFIXES.INVITATION) },
    team_id: { type: DataTypes.TEXT, allowNull: false, references: { model: 'teams', key: 'id' } },
    inviter_id: { type: DataTypes.TEXT, allowNull: false, references: { model: 'users', key: 'id' } },
    target_user_id: { type: DataTypes.TEXT, allowNull: false, references: { model: 'users', key: 'id' } },
    message: { type: DataTypes.TEXT, allowNull: true },
    status: { type: DataTypes.ENUM('pending', 'accepted', 'rejected', 'cancelled', 'expired'), allowNull: false, defaultValue: 'pending' },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    expires_at: { type: DataTypes.DATE, allowNull: false },
    decided_at: { type: DataTypes.DATE, allowNull: true }
}, { tableName: 'invitations', updatedAt: false, indexes: [{ fields: ['team_id'] }, { fields: ['target_user_id'] }, { fields: ['status'] }] });
module.exports = Invitation;
