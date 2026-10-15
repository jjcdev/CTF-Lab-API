const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');

const sequelize = getSequelize();

const Setting = sequelize.define('Setting', {
    key: {
        type: DataTypes.TEXT,
        primaryKey: true,
    },
    value: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
    type: {
        type: DataTypes.ENUM('string', 'number', 'boolean', 'json'),
        allowNull: false,
        defaultValue: 'string',
    },
    description: {
        type: DataTypes.TEXT,
        allowNull: true,
    },
    updated_by: {
        type: DataTypes.TEXT,
        allowNull: true,
        references: {
            model: 'users',
            key: 'id',
        },
    },
}, {
    tableName: 'settings',
    updatedAt: false,
});

module.exports = Setting;