const { DataTypes } = require('sequelize');
const { getSequelize } = require('../config/database');
const { generateId, PREFIXES } = require('../lib/ids');

const sequelize = getSequelize();

const Site = sequelize.define('Site', {
    id: {
        type: DataTypes.TEXT,
        primaryKey: true,
        defaultValue: () => generateId(PREFIXES.SITE),
    },
    name: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
    mode: {
        type: DataTypes.ENUM('upload', 'config'),
        allowNull: false,
    },
    template_id: {
        type: DataTypes.TEXT,
        allowNull: true,
        references: {
            model: 'site_templates',
            key: 'id',
        },
    },
    entry_point: {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: 'index.html',
    },
}, {
    tableName: 'sites',
    indexes: [
        { fields: ['mode'] },
    ],
});

module.exports = Site;