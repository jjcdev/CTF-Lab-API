const express = require('express');
const router = express.Router();
const { body, param } = require('express-validator');

const { validate } = require('../../lib/validators');
const { requireAdmin } = require('../../middleware/authorize');
const osintVerifier = require('../../services/osintVerifier');
const models = require('../../models');
const logger = require('../../lib/logger');
const { NotFoundError } = require('../../lib/errors');

// Middleware global pour s'assurer que seul l'admin accède à ces routes
router.use(requireAdmin);

// =====================================================================
// GET /admin/challenges/:id/osint/proofs
// =====================================================================
router.get('/challenges/:id/osint/proofs', async (req, res, next) => {
    try {
        const proofs = await models.OsintProofSubmission.findAll({
            where: { challenge_id: req.params.id },
            include: [
                { model: models.Team, attributes: ['id', 'name'] },
                { model: models.User, as: 'submitter', attributes: ['id', 'username'] },
                { model: models.User, as: 'reviewer', attributes: ['id', 'username'] }
            ],
            order: [['created_at', 'DESC']]
        });

        res.json(proofs.map(p => ({
            id: p.id,
            challengeId: p.challenge_id,
            teamId: p.team_id,
            teamName: p.Team?.name,
            submitterUsername: p.submitter?.username,
            fileName: p.file_name,
            filePath: p.file_path,
            mimeType: p.mime_type,
            sizeBytes: p.size_bytes,
            description: p.description,
            status: p.status,
            adminReviewNote: p.admin_review_note,
            reviewerUsername: p.reviewer?.username,
            reviewedAt: p.reviewed_at,
            createdAt: p.created_at
        })));
    } catch (err) { next(err); }
});

// =====================================================================
// POST /admin/challenges/:id/osint/proofs/:proofId/review
// =====================================================================
router.post('/challenges/:id/osint/proofs/:proofId/review', validate([
    param('proofId').trim().notEmpty(),
    body('status').isIn(['approved', 'rejected']).withMessage('Le statut doit être "approved" ou "rejected"'),
    body('reviewNote').optional().trim()
]), async (req, res, next) => {
    try {
        const result = await osintVerifier.reviewProof({
            proofId: req.params.proofId,
            adminUserId: req.user.id,
            status: req.body.status,
            reviewNote: req.body.reviewNote
        });

        logger.audit(`Preuve OSINT ${result.status}: proof ${req.params.proofId} par admin ${req.user.id}`);
        res.json({ success: true, message: `Preuve ${result.status === 'approved' ? 'approuvée' : 'rejetée'}.` });
    } catch (err) { next(err); }
});

// =====================================================================
// PUT /admin/challenges/:id/osint
// =====================================================================
router.put('/challenges/:id/osint', validate([
    body('mode').optional().isIn(['simulated', 'hybrid', 'real']),
    body('internetEnabled').optional().isBoolean(),
    body('allowlist').optional().isArray(),
    body('verificationType').optional().isIn(['static_flag', 'question_answer', 'chain', 'proof_submission']),
    body('questions').optional().isArray()
]), async (req, res, next) => {
    try {
        const challenge = await models.Challenge.findByPk(req.params.id);
        if (!challenge) throw new NotFoundError('Challenge');

        let osintCfg = await models.OsintConfig.findOne({ where: { challenge_id: req.params.id } });
        
        if (!osintCfg) {
            osintCfg = await models.OsintConfig.create({
                challenge_id: req.params.id,
                mode: req.body.mode || 'simulated',
                internet_enabled: req.body.internetEnabled || false,
                allowlist: req.body.allowlist || [],
                verification_type: req.body.verificationType || 'static_flag'
            });
        } else {
            await osintCfg.update({
                mode: req.body.mode || osintCfg.mode,
                internet_enabled: req.body.internetEnabled ?? osintCfg.internet_enabled,
                allowlist: req.body.allowlist ?? osintCfg.allowlist,
                verification_type: req.body.verificationType || osintCfg.verification_type
            });
        }

        // Gestion des questions (suppression et recréation pour simplifier la mise à jour)
        if (Array.isArray(req.body.questions)) {
            await models.OsintQuestion.destroy({ where: { challenge_id: req.params.id } });
            for (let i = 0; i < req.body.questions.length; i++) {
                const q = req.body.questions[i];
                await models.OsintQuestion.create({
                    challenge_id: req.params.id,
                    order_index: i + 1,
                    question_text: q.text,
                    answers: q.answers || [],
                    case_sensitive: q.caseSensitive || false,
                    depends_on_question_id: q.dependsOn || null,
                    hint: q.hint || null
                });
            }
        }

        logger.audit(`Configuration OSINT mise à jour pour le challenge ${req.params.id} par admin ${req.user.id}`);
        res.json({ success: true, message: 'Configuration OSINT mise à jour.' });
    } catch (err) { next(err); }
});

module.exports = router;