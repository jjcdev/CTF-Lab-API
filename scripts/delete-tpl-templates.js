const models = require('../models');
const { getSequelize } = require('../config/database');

(async () => {
    try {
        const count = await models.SiteTemplate.destroy({ where: { is_system: true } });
        console.log(`${count} templates DB supprimés`);
        await getSequelize().close();
        process.exit(0);
    } catch (err) {
        console.error('Erreur:', err.message);
        process.exit(1);
    }
})();