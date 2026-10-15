const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');

const sequelize = getSequelize();

const ChallengeHint = sequelize.define('ChallengeHint', {
    id: {
        type: DataTypes.TEXT,
        primaryKey: true,
        defaultValue: () => generateId(PREFIXES.HINT),
    },
    challenge_id: {
        type: DataTypes.TEXT,
        allowNull: false,
        references: {
            model: 'challenges',
            key: 'id',
        },
    },
    index_order: {
        type: DataTypes.INTEGER,
        allowNull: false,
    },
    text: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
    cost: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
    },
    is_free: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
    },
}, {
    tableName: 'challenge_hints',
    indexes: [
        { fields: ['challenge_id'] },
        { unique: true, fields: ['challenge_id', 'index_order'] },
    ],
});

module.exports = ChallengeHint;