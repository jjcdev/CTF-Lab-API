const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { body } = require('express-validator');

const { authenticate } = require('../middleware/authenticate');
const {
    requireTeamMember,
    requireTeamCaptain,
} = require('../middleware/authorize');
const { validate } = require('../lib/validators');
const teamService = require('../services/teamService');
const models = require('../models');
const config = require('../config');
const constants = require('../lib/constants');
const { NotFoundError } = require('../lib/errors');
const teamAdminService = require('../../services/teamAdminService');
// ============================================
// MULTER — LOGO D'ÉQUIPE
// ============================================
const logoStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        const dir = config.uploads.logosDir;
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        cb(null, dir);
    },
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const id = req.body?.teamId || `tmp-${Date.now()}`;
        cb(null, `${id}${ext}`);
    },
});

const logoUpload = multer({
    storage: logoStorage,
    limits: { fileSize: constants.UPLOAD_LIMITS.logo },
    fileFilter: (req, file, cb) => {
        if (constants.ALLOWED_MIME_TYPES.logo.includes(file.mimetype)) cb(null, true);
        else cb(new Error('Type de fichier non autorisé pour le logo'));
    },
});

// Toutes les routes équipes exigent une authentification
router.use(authenticate);

// =====================================================================
// ⚠️ ORDRE CRITIQUE : routes littérales AVANT routes paramétrées
// =====================================================================

// ---------------------------------------------------------------------
// GET /teams — liste publique
// ---------------------------------------------------------------------
router.get('/',
    validate([
        query('search').optional(),
        query('page').optional().isInt({ min: 1 }).toInt(),
        query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
    ]),
    async (req, res, next) => {
        try {
            res.json(await teamAdminService.listTeams({
                search: req.query.search,
                page: parseInt(req.query.page) || 1,
                limit: parseInt(req.query.limit) || 50,
            }));
        } catch (err) { next(err); }
    }
);

router.delete('/:id', async (req, res, next) => {
    try {
        await teamAdminService.deleteTeam(req.params.id, req.user.id);
        res.json({ success: true, message: 'Équipe supprimée.' });
    } catch (err) { next(err); }
});

router.post(
    '/:id/force-member',
    validate([
        body('userId').trim().notEmpty(),
    ]),
    async (req, res, next) => {
        try {
            await teamAdminService.forceAddMember(req.params.id, req.body.userId, req.user.id);
            res.json({ success: true, message: 'Membre ajouté de force.' });
        } catch (err) { next(err); }
    }
);


// ---------------------------------------------------------------------
// GET /teams/search?q=  (avant /:id)
// ---------------------------------------------------------------------
router.get('/search',
    validate([
        body('q').optional(),
    ]),
    async (req, res, next) => {
        try {
            const q = (req.query.q || '').trim();
            if (q.length < 2) {
                return res.json({ query: q, results: [] });
            }
            res.json(await teamService.searchTeams(q));
        } catch (err) { next(err); }
    }
);

// ---------------------------------------------------------------------
// GET /teams/me  (avant /:id)
// ---------------------------------------------------------------------
router.get('/me', async (req, res, next) => {
    try {
        const team = await teamService.getMyTeam(req.user.id);
        if (!team) {
            return res.status(404).json({
                success: false,
                error: {
                    code: 'NOT_TEAM_MEMBER',
                    title: 'Hors équipe',
                    message: 'Vous n\'appartenez à aucune équipe.',
                    severity: 'info',
                    displayType: 'modal',
                },
            });
        }
        res.json(team);
    } catch (err) { next(err); }
});

// ---------------------------------------------------------------------
// PUT /teams/me (capitaine, multipart)
// ---------------------------------------------------------------------
router.put('/me',
    requireTeamCaptain,
    logoUpload.single('logo'),
    validate([
        body('name').optional().trim().isLength({ min: 3, max: 50 }),
        body('joinCode').optional(),
    ]),
    async (req, res, next) => {
        try {
            const team = await teamService.updateMyTeam({
                user: req.user._user,
                name: req.body.name,
                joinCode: req.body.joinCode,
                logoFile: req.file,
            });

            res.json({
                success: true,
                message: 'Informations mises à jour.',
                team,
            });
        } catch (err) { next(err); }
    }
);

// ---------------------------------------------------------------------
// POST /teams/leave
// ---------------------------------------------------------------------
router.post('/leave',
    requireTeamMember,
    async (req, res, next) => {
        try {
            const result = await teamService.leaveTeam({ user: req.user._user });

            res.json({
                success: true,
                message: result.dissolved
                    ? 'Vous avez quitté l\'équipe. L\'équipe vide a été dissoute.'
                    : 'Vous avez quitté l\'équipe.',
            });
        } catch (err) { next(err); }
    }
);

// ---------------------------------------------------------------------
// GET /teams/me/activity  (avant /:id)
// ---------------------------------------------------------------------
router.get('/me/activity',
    requireTeamMember,
    async (req, res, next) => {
        try {
            res.json(await teamService.getTeamActivity(req.user.id));
        } catch (err) { next(err); }
    }
);

// ---------------------------------------------------------------------
// POST /teams/me/transfer-captain
// ---------------------------------------------------------------------
router.post('/me/transfer-captain',
    requireTeamCaptain,
    validate([
        body('newCaptainUserId').trim().notEmpty(),
        body('captainConfirmPassword').notEmpty(),
    ]),
    async (req, res, next) => {
        try {
            const { newCaptainUserId, captainConfirmPassword } = req.body;
            await teamService.transferCaptain({
                user: req.user._user,
                newCaptainUserId,
                captainConfirmPassword,
            });

            res.json({
                success: true,
                message: `Rôle transféré à ${newCaptainUserId}.`,
            });
        } catch (err) { next(err); }
    }
);

// ---------------------------------------------------------------------
// DELETE /teams/me/members/:userId
// ---------------------------------------------------------------------
router.delete('/me/members/:userId',
    requireTeamCaptain,
    validate([
        body('captainConfirmPassword').notEmpty(),
    ]),
    async (req, res, next) => {
        try {
            const { captainConfirmPassword } = req.body;
            await teamService.kickMember({
                user: req.user._user,
                targetUserId: req.params.userId,
                captainConfirmPassword,
            });

            res.json({
                success: true,
                message: 'Membre exclu de l\'équipe.',
            });
        } catch (err) { next(err); }
    }
);

// ---------------------------------------------------------------------
// DELETE /teams/me — dissolution
// ---------------------------------------------------------------------
router.delete('/me',
    requireTeamCaptain,
    validate([
        body('captainConfirmPassword').notEmpty(),
        body('confirmTeamName').trim().notEmpty(),
    ]),
    async (req, res, next) => {
        try {
            const { captainConfirmPassword, confirmTeamName } = req.body;
            await teamService.dissolveTeam({
                user: req.user._user,
                captainConfirmPassword,
                confirmTeamName,
            });

            res.json({
                success: true,
                message: 'Équipe dissoute définitivement.',
            });
        } catch (err) { next(err); }
    }
);

// =====================================================================
// ROUTES PUBLIQUES PARAMÉTRÉES (après les littérales)
// =====================================================================

// ---------------------------------------------------------------------
// POST /teams (multipart) — création
// ---------------------------------------------------------------------
router.post('/',
    logoUpload.single('logo'),
    validate([
        body('name').trim().notEmpty().isLength({ min: 3, max: 50 }),
        body('joinCode').optional(),
    ]),
    async (req, res, next) => {
        try {
            const team = await teamService.createTeam({
                user: req.user._user,
                name: req.body.name,
                joinCode: req.body.joinCode,
                logoFile: req.file,
            });

            res.status(201).json({
                success: true,
                message: 'Équipe créée. Vous êtes Capitaine.',
                team,
            });
        } catch (err) { next(err); }
    }
);

// ---------------------------------------------------------------------
// GET /teams/:id — détail public (SANS joinCode, SANS emails)
// ---------------------------------------------------------------------
router.get('/:id', async (req, res, next) => {
    try {
        res.json(await teamService.getTeamPublic(req.params.id));
    } catch (err) { next(err); }
});

module.exports = router;