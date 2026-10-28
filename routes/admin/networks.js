const express = require('express');
const router = express.Router();
const { fn, col, Op } = require('sequelize');

const models = require('../../models');
const config = require('../../config');

const BINOME_PREFIX = process.env.CTF_BINOME_PREFIX || 'binome';
const MAX_BINOMES = parseInt(process.env.CTF_MAX_BINOMES, 10) || 15;

router.get('/', async (req, res, next) => {
    try {
        const teams = await models.Team.findAll({
            where: { dissolved_at: null, binome_number: { [Op.ne]: null } },
            attributes: ['id', 'name', 'binome_number'],
            order: [['binome_number', 'ASC']],
        });
        const teamByBinome = Object.fromEntries(teams.map(t => [t.binome_number, t]));

        const deployments = await models.SiteDeployment.findAll({
            where: { deployed: true },
            attributes: ['network_id', [fn('COUNT', col('id')), 'count']],
            group: ['network_id'],
            raw: true,
        });
        const deploymentCounts = Object.fromEntries(deployments.map(d => [d.network_id, Number(d.count)]));

        const networks = [];
        for (let i = 1; i <= MAX_BINOMES; i++) {
            const binomeId = String(i).padStart(2, '0');
            const networkId = `net-${BINOME_PREFIX}-${binomeId}`;
            const team = teamByBinome[i];

            networks.push({
                id: networkId,
                name: `Réseau Binôme ${binomeId}`,
                description: `Réseau isolé pour le binôme ${binomeId}`,
                binomeNumber: i,
                teamId: team?.id || null,
                teamName: team?.name || null,
                assigned: !!team,
                sitesCount: deploymentCounts[networkId] || 0,
                maxSites: 20,
            });
        }

        res.json(networks);
    } catch (err) {
        next(err);
    }
});

module.exports = router;