const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');

const sequelize = getSequelize();

const Challenge = sequelize.define('Challenge', {
    id: { type: DataTypes.TEXT, primaryKey: true, defaultValue: () => generateId(PREFIXES.CHALLENGE) },
    title: { type: DataTypes.TEXT, allowNull: false },
    category: { type: DataTypes.TEXT, allowNull: false },
    context: { type: DataTypes.TEXT, allowNull: true },
    instructions: { type: DataTypes.TEXT, allowNull: true, get() { const raw = this.getDataValue('instructions'); return raw ? JSON.parse(raw) : null; }, set(v) { this.setDataValue('instructions', JSON.stringify(v)); } },
    points: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 100 },
    calculated_level: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    status: { type: DataTypes.ENUM('draft', 'published', 'unpublished'), allowNull: false, defaultValue: 'draft' },
    order_index: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    attempts_allowed: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 10 },
    rate_limit_seconds: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 15 },
    file_submission_required: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    target_config_json: { type: DataTypes.TEXT, allowNull: true, get() { const raw = this.getDataValue('target_config_json'); return raw ? JSON.parse(raw) : null; }, set(v) { this.setDataValue('target_config_json', JSON.stringify(v)); } },
    flag_config_json: { type: DataTypes.TEXT, allowNull: false, get() { const raw = this.getDataValue('flag_config_json'); return raw ? JSON.parse(raw) : null; }, set(v) { this.setDataValue('flag_config_json', JSON.stringify(v)); } },
    team_constraints_json: { type: DataTypes.TEXT, allowNull: true, get() { const raw = this.getDataValue('team_constraints_json'); return raw ? JSON.parse(raw) : null; }, set(v) { this.setDataValue('team_constraints_json', JSON.stringify(v)); } },
    prerequisites_json: { type: DataTypes.TEXT, allowNull: true, get() { const raw = this.getDataValue('prerequisites_json'); return raw ? JSON.parse(raw) : null; }, set(v) { this.setDataValue('prerequisites_json', JSON.stringify(v)); } },
    published_at: { type: DataTypes.DATE, allowNull: true },
}, {
    tableName: 'challenges',
    indexes: [{ fields: ['status'] }, { fields: ['order_index'] }, { fields: ['category'] }, { fields: ['calculated_level'] }],
});

module.exports = Challenge;