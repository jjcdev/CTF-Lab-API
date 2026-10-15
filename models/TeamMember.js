const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');

const sequelize = getSequelize();

const TeamMember = sequelize.define('TeamMember', {
    id: {
        type: DataTypes.TEXT,
        primaryKey: true,
        defaultValue: () => generateId(PREFIXES.TEAM_MEMBER || 'tm'),
    },
    team_id: {
        type: DataTypes.TEXT,
        allowNull: false,
        references: {
            model: 'teams',
            key: 'id',
        },
    },
    user_id: {
        type: DataTypes.TEXT,
        allowNull: false,
        unique: true,
        references: {
            model: 'users',
            key: 'id',
        },
    },
    role: {
        type: DataTypes.ENUM('captain', 'member'),
        allowNull: false,
        defaultValue: 'member',
    },
    joined_at: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
    },
}, {
    tableName: 'team_members',
    timestamps: false,
    indexes: [
        { fields: ['team_id'] },
        { fields: ['user_id'] },
        { unique: true, fields: ['team_id', 'user_id'] },
    ],
});

module.exports = TeamMember;