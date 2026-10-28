module.exports = {
    version: 4,
    name: 'add_team_binome_number',
    up: async (queryInterface, Sequelize) => {
        const table = await queryInterface.describeTable('teams');
        if (!table.binome_number) {
            await queryInterface.addColumn('teams', 'binome_number', {
                type: Sequelize.INTEGER,
                allowNull: true,
            });
            await queryInterface.addIndex('teams', ['binome_number'], { unique: true });
        }
    },
    down: async (queryInterface) => {
        await queryInterface.removeIndex('teams', ['binome_number']).catch(() => {});
        await queryInterface.removeColumn('teams', 'binome_number').catch(() => {});
    },
};