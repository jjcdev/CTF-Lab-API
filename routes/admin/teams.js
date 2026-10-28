const express = require('express');
const router = express.Router();
const { body, query } = require('express-validator');

const { validate } = require('../../lib/validators');
const teamAdminService = require('../../services/teamAdminService');
const models = require('../../models');
const { generateId, PREFIXES } = require('../../lib/ids');
const { ValidationError, NotFoundError } = require('../../lib/errors');
const { getSequelize } = require('../../config/database');
const bcrypt = require('bcrypt');
const config = require('../../config');

router.get('/', validate([
    query('search').optional().trim(),
    query('page').optional().isInt({ min: 1 }).toInt(),
    query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
]), async (req, res, next) => {
    try {
        res.json(await teamAdminService.listTeams({
            search: req.query.search,
            page: parseInt(req.query.page) || 1,
            limit: parseInt(req.query.limit) || 50,
        }));
    } catch (err) {
        next(err);
    }
});

router.post('/', validate([
    body('name').trim().isLength({ min: 3, max: 50 }),
    body('captainUsername').trim().notEmpty(),
    body('binomeNumber').optional().isInt({ min: 1, max: 999 }).toInt(),
]), async (req, res, next) => {
    try {
        const { name, captainUsername, binomeNumber } = req.body;

        const captain = await models.User.findOne({ where: { username: captainUsername } });
        if (!captain) throw new NotFoundError('Utilisateur capitaine');

        const existingMember = await models.TeamMember.findOne({ where: { user_id: captain.id } });
        if (existingMember) throw new ValidationError([{ field: 'captainUsername', message: 'Utilisateur déjà dans une équipe' }]);

        if (binomeNumber !== undefined && binomeNumber !== null) {
            const taken = await models.Team.findOne({ where: { binome_number: binomeNumber } });
            if (taken) throw new ValidationError([{ field: 'binomeNumber', message: `Binôme ${binomeNumber} déjà assigné` }]);
        }

        const team = await getSequelize().transaction(async (tx) => {
            const newTeam = await models.Team.create({
                id: generateId(PREFIXES.TEAM),
                name,
                captain_id: captain.id,
                max_members: 4,
                binome_number: binomeNumber ?? null,
            }, { transaction: tx });
            await models.TeamMember.create({
                team_id: newTeam.id, user_id: captain.id, role: 'captain',
            }, { transaction: tx });
            return newTeam;
        });

        res.status(201).json({
            success: true,
            team: {
                id: team.id,
                name: team.name,
                captainId: team.captain_id,
                binomeNumber: team.binome_number,
            },
        });
    } catch (err) {
        next(err);
    }
});

router.delete('/:id', async (req, res, next) => {
    try {
        await teamAdminService.deleteTeam(req.params.id, req.user.id);
        res.json({ success: true, message: 'Équipe supprimée.' });
    } catch (err) {
        next(err);
    }
});

router.post('/:id/force-member', validate([
    body('userId').trim().notEmpty(),
]), async (req, res, next) => {
    try {
        await teamAdminService.forceAddMember(req.params.id, req.body.userId, req.user.id);
        res.json({ success: true, message: 'Membre ajouté de force.' });
    } catch (err) {
        next(err);
    }
});

router.put('/:id/binome', validate([
    body('binomeNumber').isInt({ min: 1, max: 999 }).toInt(),
]), async (req, res, next) => {
    try {
        const team = await models.Team.findByPk(req.params.id);
        if (!team) throw new NotFoundError('Équipe');

        const taken = await models.Team.findOne({ where: { binome_number: req.body.binomeNumber } });
        if (taken && taken.id !== team.id) {
            throw new ValidationError([{ field: 'binomeNumber', message: `Binôme déjà assigné à ${taken.name}` }]);
        }

        await team.update({ binome_number: req.body.binomeNumber });
        res.json({ success: true, binomeNumber: team.binome_number });
    } catch (err) {
        next(err);
    }
});

module.exports = router;