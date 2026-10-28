const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const sequelize = getSequelize();
const OsintConfig = sequelize.define('OsintConfig', {
    id: { type: DataTypes.TEXT, primaryKey: true, defaultValue: () => `osint-cfg-${Date.now()}-${Math.random().toString(36).substring(2, 9)}` },
    challenge_id: { type: DataTypes.TEXT, allowNull: false, unique: true, references: { model: 'challenges', key: 'id' } },
    mode: { type: DataTypes.ENUM('simulated', 'hybrid', 'real'), allowNull: false, defaultValue: 'simulated' },
    internet_enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    allowlist: { type: DataTypes.TEXT, allowNull: true, get() { const raw = this.getDataValue('allowlist'); return raw ? JSON.parse(raw) : []; }, set(v) { this.setDataValue('allowlist', JSON.stringify(v)); } },
    verification_type: { type: DataTypes.ENUM('static_flag', 'question_answer', 'chain', 'proof_submission'), allowNull: false, defaultValue: 'static_flag' },
    max_internet_duration_minutes: { type: DataTypes.INTEGER, allowNull: true, defaultValue: 30 },
    max_requests_per_team: { type: DataTypes.INTEGER, allowNull: true, defaultValue: 500 }
}, { tableName: 'osint_configs', updatedAt: false });
module.exports = OsintConfig;
