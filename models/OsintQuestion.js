const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const sequelize = getSequelize();
const OsintQuestion = sequelize.define('OsintQuestion', {
    id: { type: DataTypes.TEXT, primaryKey: true, defaultValue: () => `osint-q-${Date.now()}-${Math.random().toString(36).substring(2, 9)}` },
    challenge_id: { type: DataTypes.TEXT, allowNull: false, references: { model: 'challenges', key: 'id' } },
    order_index: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    question_text: { type: DataTypes.TEXT, allowNull: false },
    answers: { type: DataTypes.TEXT, allowNull: false, get() { const raw = this.getDataValue('answers'); return raw ? JSON.parse(raw) : []; }, set(v) { this.setDataValue('answers', JSON.stringify(v)); } },
    case_sensitive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    depends_on_question_id: { type: DataTypes.TEXT, allowNull: true },
    hint: { type: DataTypes.TEXT, allowNull: true }
}, { tableName: 'osint_questions', indexes: [{ fields: ['challenge_id'] }, { fields: ['order_index'] }] });
module.exports = OsintQuestion;
