const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');
const sequelize = getSequelize();
const ChallengeAttachment = sequelize.define('ChallengeAttachment', {
    id: { type: DataTypes.TEXT, primaryKey: true, defaultValue: () => generateId(PREFIXES.ATTACHMENT) },
    challenge_id: { type: DataTypes.TEXT, allowNull: false, references: { model: 'challenges', key: 'id' } },
    file_name: { type: DataTypes.TEXT, allowNull: false },
    file_path: { type: DataTypes.TEXT, allowNull: false },
    mime_type: { type: DataTypes.TEXT, allowNull: false },
    size_bytes: { type: DataTypes.INTEGER, allowNull: false },
    sha256: { type: DataTypes.TEXT, allowNull: false }
}, { tableName: 'challenge_attachments', updatedAt: false, indexes: [{ fields: ['challenge_id'] }] });
module.exports = ChallengeAttachment;
