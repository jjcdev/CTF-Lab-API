const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');

const sequelize = getSequelize();
const FlagAccessToken = sequelize.define('FlagAccessToken', {
    id: { type: DataTypes.TEXT, primaryKey: true, defaultValue: () => generateId(PREFIXES.FLAG_TOKEN) },
    team_id: { type: DataTypes.TEXT, allowNull: false, references: { model: 'teams', key: 'id' } },
    challenge_id: { type: DataTypes.TEXT, allowNull: false, references: { model: 'challenges', key: 'id' } },
    site_id: { type: DataTypes.TEXT, allowNull: true, references: { model: 'sites', key: 'id' } },
    token: { type: DataTypes.TEXT, allowNull: false, unique: true },
    expires_at: { type: DataTypes.DATE, allowNull: false },
    revoked: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    used: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, {
    tableName: 'flag_access_tokens',
    updatedAt: false,
    indexes: [
        { fields: ['team_id'] },
        { fields: ['token'] },
        { fields: ['expires_at'] },
        { fields: ['used'] },
    ],
});
module.exports = FlagAccessToken;