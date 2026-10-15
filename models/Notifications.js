const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');

const sequelize = getSequelize();

const Notification = sequelize.define('Notification', {
    id: {
        type: DataTypes.TEXT,
        primaryKey: true,
        defaultValue: () => generateId(PREFIXES.NOTIFICATION),
    },
    user_id: {
        type: DataTypes.TEXT,
        allowNull: false,
        references: {
            model: 'users',
            key: 'id',
        },
    },
    type: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
    title: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
    message: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
    payload_json: {
        type: DataTypes.TEXT,
        allowNull: true,
        get() {
            const raw = this.getDataValue('payload_json');
            return raw ? JSON.parse(raw) : null;
        },
        set(value) {
            this.setDataValue('payload_json', JSON.stringify(value));
        },
    },
    severity: {
        type: DataTypes.ENUM('info', 'warning', 'error', 'success'),
        allowNull: false,
        defaultValue: 'info',
    },
    is_read: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
    },
    read_at: {
        type: DataTypes.DATE,
        allowNull: true,
    },
}, {
    tableName: 'notifications',
    indexes: [
        { fields: ['user_id'] },
        { fields: ['is_read'] },
        { fields: ['created_at'] },
    ],
});

module.exports = Notification;