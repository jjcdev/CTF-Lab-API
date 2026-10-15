const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');
const { randomBytes } = require('crypto');

const sequelize = getSequelize();

const RefreshToken = sequelize.define('RefreshToken', {
    id: {
        type: DataTypes.TEXT,
        primaryKey: true,
        defaultValue: () => generateId(PREFIXES.REFRESH_TOKEN),
    },
    user_id: {
        type: DataTypes.TEXT,
        allowNull: false,
        references: { model: 'users', key: 'id' },
    },
    token_hash: {
        type: DataTypes.TEXT,
        allowNull: false,
        unique: true,
    },
    family_id: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
    expires_at: {
        type: DataTypes.DATE,
        allowNull: false,
    },
    revoked: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
    },
    revoked_at: {
        type: DataTypes.DATE,
        allowNull: true,
    },
    replaced_by: {
        type: DataTypes.TEXT,
        allowNull: true,
        references: { model: 'refresh_tokens', key: 'id' },
    },
    ip_address: {
        type: DataTypes.TEXT,
        allowNull: true,
    },
    user_agent: {
        type: DataTypes.TEXT,
        allowNull: true,
    },
}, {
    tableName: 'refresh_tokens',
    updatedAt: false,
    indexes: [
        { fields: ['user_id'] },
        { fields: ['token_hash'] },
        { fields: ['family_id'] },
        { fields: ['expires_at'] },
    ],
});

/**
 * Génère un token refresh opaque (non-JWT, stocké en BDD)
 */
RefreshToken.generateRawToken = function() {
    return 'rt_' + randomBytes(32).toString('base64url');
};

module.exports = RefreshToken;