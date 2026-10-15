const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');

const sequelize = getSequelize();

const ChallengeSubmission = sequelize.define('ChallengeSubmission', {
    id: {
        type: DataTypes.TEXT,
        primaryKey: true,
        defaultValue: () => generateId(PREFIXES.CHALLENGE_SUBMISSION || 'rendu'),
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
    user_id: {
        type: DataTypes.TEXT,
        allowNull: false,
        references: { model: 'users', key: 'id' },
    },
    file_name: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
    file_path: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
    mime_type: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
    size_bytes: {
        type: DataTypes.INTEGER,
        allowNull: false,
    },
    sha256: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
}, {
    tableName: 'challenge_submissions',
    indexes: [
        { fields: ['challenge_id'] },
        { fields: ['team_id'] },
    ],
});

module.exports = ChallengeSubmission;