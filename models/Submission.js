const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');
const sequelize = getSequelize();
const Submission = sequelize.define('Submission', {
    id: { type: DataTypes.TEXT, primaryKey: true, defaultValue: () => generateId(PREFIXES.SUBMISSION) },
    challenge_id: { type: DataTypes.TEXT, allowNull: false, references: { model: 'challenges', key: 'id' } },
    team_id: { type: DataTypes.TEXT, allowNull: false, references: { model: 'teams', key: 'id' } },
    user_id: { type: DataTypes.TEXT, allowNull: false, references: { model: 'users', key: 'id' } },
    flag_submitted: { type: DataTypes.TEXT, allowNull: false },
    is_correct: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    points_earned: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    is_first_blood: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    ip_address: { type: DataTypes.TEXT, allowNull: true },
    user_agent: { type: DataTypes.TEXT, allowNull: true }
}, { tableName: 'submissions', indexes: [{ fields: ['challenge_id'] }, { fields: ['team_id'] }, { fields: ['user_id'] }, { fields: ['is_correct'] }, { fields: ['created_at'] }] });
module.exports = Submission;
