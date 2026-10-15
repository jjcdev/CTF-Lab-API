const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');

const sequelize = getSequelize();

const Team = sequelize.define('Team', {
    id: {
        type: DataTypes.TEXT,
        primaryKey: true,
        defaultValue: () => generateId(PREFIXES.TEAM),
    },
    name: {
        type: DataTypes.TEXT,
        allowNull: false,
        unique: true,
    },
    logo_url: {
        type: DataTypes.TEXT,
        allowNull: true,
    },
    join_code: {
        type: DataTypes.TEXT,
        allowNull: true,
    },
    captain_id: {
        type: DataTypes.TEXT,
        allowNull: false,
        references: {
            model: 'users',
            key: 'id',
        },
    },
    max_members: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 4,
    },
    color: {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: '#3B82F6',
    },
    dissolved_at: {
        type: DataTypes.DATE,
        allowNull: true,
    },
}, {
    tableName: 'teams',
    indexes: [
        { fields: ['name'] },
        { fields: ['captain_id'] },
    ],
});

module.exports = Team;