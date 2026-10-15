const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');

const sequelize = getSequelize();

const User = sequelize.define('User', {
    id: {
        type: DataTypes.TEXT,
        primaryKey: true,
        defaultValue: () => generateId(PREFIXES.USER),
    },
    username: {
        type: DataTypes.TEXT,
        allowNull: false,
        unique: true,
    },
    full_name: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
    email: {
        type: DataTypes.TEXT,
        allowNull: false,
        unique: true,
    },
    password_hash: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
    avatar_url: {
        type: DataTypes.TEXT,
        allowNull: true,
    },
    role: {
        type: DataTypes.ENUM('user', 'admin'),
        allowNull: false,
        defaultValue: 'user',
    },
    must_change_password: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
    },
    is_banned: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
    },
    ban_reason: {
        type: DataTypes.TEXT,
        allowNull: true,
    },
    banned_at: {
        type: DataTypes.DATE,
        allowNull: true,
    },
    last_login_at: {
        type: DataTypes.DATE,
        allowNull: true,
    },
}, {
    tableName: 'users',
    indexes: [
        { fields: ['username'] },
        { fields: ['email'] },
        { fields: ['role'] },
    ],
});

module.exports = User;