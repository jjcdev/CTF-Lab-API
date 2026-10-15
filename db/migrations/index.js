// Registre ordonné des migrations
// IMPORTANT: l'ordre est critique, ne jamais réordonner

const initial = require('./001_initial');
const sites = require('./002_sites');

module.exports = [
    initial,
    sites,
    // Ajoutez les nouvelles migrations ici, dans l'ordre
];