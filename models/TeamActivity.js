const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');

const sequelize = getSequelize();

const TeamActivity = sequelize.define('TeamActivity', {
    id: {
        type: DataTypes.TEXT,
        primaryKey: true,
        defaultValue: () => generateId(PREFIXES.ACTIVITY),
    },
    team_id: {
        type: DataTypes.TEXT,
        allowNull: false,
        references: { model: 'teams', key: 'id' },
    },
    actor_id: {
        type: DataTypes.TEXT,
        allowNull: false,
        references: { model: 'users', key: 'id' },
    },
    type: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
    message: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
    metadata_json: {
        type: DataTypes.TEXT,
        allowNull: true,
        get() {
            const raw = this.getDataValue('metadata_json');
            return raw ? JSON.parse(raw) : null;
        },
        set(value) {
            this.setDataValue('metadata_json', value ? JSON.stringify(value) : null);
        },
    },
}, {
    tableName: 'team_activity',
    updatedAt: false,
    indexes: [
        { fields: ['team_id'] },
        { fields: ['created_at'] },
    ],
});

module.exports = TeamActivity;