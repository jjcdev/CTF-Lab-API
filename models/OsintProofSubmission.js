const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const sequelize = getSequelize();
const OsintProofSubmission = sequelize.define('OsintProofSubmission', {
    id: { type: DataTypes.TEXT, primaryKey: true, defaultValue: () => `proof-${Date.now()}-${Math.random().toString(36).substring(2, 9)}` },
    challenge_id: { type: DataTypes.TEXT, allowNull: false, references: { model: 'challenges', key: 'id' } },
    team_id: { type: DataTypes.TEXT, allowNull: false, references: { model: 'teams', key: 'id' } },
    user_id: { type: DataTypes.TEXT, allowNull: false, references: { model: 'users', key: 'id' } },
    file_name: { type: DataTypes.TEXT, allowNull: false },
    file_path: { type: DataTypes.TEXT, allowNull: false },
    mime_type: { type: DataTypes.TEXT, allowNull: false },
    size_bytes: { type: DataTypes.INTEGER, allowNull: false },
    description: { type: DataTypes.TEXT, allowNull: true },
    status: { type: DataTypes.ENUM('pending', 'approved', 'rejected'), allowNull: false, defaultValue: 'pending' },
    admin_review_note: { type: DataTypes.TEXT, allowNull: true },
    reviewed_by: { type: DataTypes.TEXT, allowNull: true, references: { model: 'users', key: 'id' } },
    reviewed_at: { type: DataTypes.DATE, allowNull: true }
}, { tableName: 'osint_proof_submissions', indexes: [{ fields: ['challenge_id'] }, { fields: ['team_id'] }, { fields: ['status'] }] });
module.exports = OsintProofSubmission;
