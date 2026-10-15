const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');

const sequelize = getSequelize();

const ChallengeStart = sequelize.define('ChallengeStart', {
    id: {
        type: DataTypes.TEXT,
        primaryKey: true,
        defaultValue: () => generateId(PREFIXES.CHALLENGE_START || 'cstart'),
    },
    challenge_id: {
        type: DataTypes.TEXT,
        allowNull: false,
        references: { model: 'challenges', key: 'id' },
    },
    team_id: {
        type: DataTypes.TEXT,
        allowNull: false,
        references: { model: 'teams', key: 'id' },
    },
    started_by: {
        type: DataTypes.TEXT,
        allowNull: false,
        references: { model: 'users', key: 'id' },
    },
    team_snapshot_json: {
        type: DataTypes.TEXT,
        allowNull: false,
        get() {
            const raw = this.getDataValue('team_snapshot_json');
            return raw ? JSON.parse(raw) : null;
        },
        set(value) {
            this.setDataValue('team_snapshot_json', JSON.stringify(value));
        },
    },
    composition_locked: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
    },
    locked_at: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
    },
}, {
    tableName: 'challenge_starts',
    updatedAt: false,
    indexes: [
        { fields: ['challenge_id'] },
        { fields: ['team_id'] },
        { unique: true, fields: ['challenge_id', 'team_id'] },
    ],
});

module.exports = ChallengeStart;