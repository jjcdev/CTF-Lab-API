const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const { Op } = require('sequelize');

const models = require('../models');
const config = require('../config');
const logger = require('../lib/logger');
const { generateId, PREFIXES } = require('../lib/ids');
const scoreboardService = require('./scoreboardService');
const { getSequelize } = require('../config/database');
const { NotFoundError, NotTeamMemberError, ValidationError } = require('../lib/errors');

// ============================================
// NORMALISATION DE TEXTE (Fuzzy matching basique)
// ============================================
function normalizeText(text, caseSensitive = false) {
    if (!text) return '';
    let normalized = text.trim();
    if (!caseSensitive) {
        normalized = normalized.toLowerCase();
    }
    // Suppression des accents
    normalized = normalized.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    // Suppression des espaces multiples
    normalized = normalized.replace(/\s+/g, ' ');
    return normalized;
}

// ============================================
// VÉRIFICATION QUESTION / RÉPONSE
// ============================================
async function verifyQuestionAnswer({ challengeId, teamId, userId, questionId, answerText }) {
    const question = await models.OsintQuestion.findOne({
        where: { id: questionId, challenge_id: challengeId },
        include: [{ model: models.OsintQuestion, as: 'dependsOn' }]
    });

    if (!question) throw new NotFoundError('Question introuvable');

    // Vérifier la dépendance (mode chaîne)
    if (question.depends_on_question_id) {
        const prevAnswered = await models.Submission.findOne({
            where: {
                challenge_id: challengeId,
                team_id: teamId,
                flag_submitted: `__OSINT_QA__:${question.depends_on_question_id}`,
                is_correct: 1
            }
        });
        if (!prevAnswered) {
            throw new ValidationError([{ field: 'questionId', message: 'Vous devez d\'abord répondre correctement à la question précédente.' }]);
        }
    }

    // Normaliser la réponse de l'utilisateur et les réponses acceptées
    const userAnswer = normalizeText(answerText, question.case_sensitive);
    const isCorrect = question.answers.some(accepted => {
        const normalizedAccepted = normalizeText(accepted, question.case_sensitive);
        return userAnswer === normalizedAccepted;
    });

    // Enregistrer la tentative
    await models.Submission.create({
        challenge_id: challengeId,
        team_id: teamId,
        user_id: userId,
        flag_submitted: `__OSINT_QA__:${questionId}`,
        is_correct: isCorrect ? 1 : 0,
        points_earned: isCorrect ? 50 : 0, // Points fixes pour les questions OSINT, ajustable
        is_first_blood: 0
    });

    if (isCorrect) {
        await scoreboardService.invalidateCache();
        logger.info(`Réponse OSINT correcte: team ${teamId}, question ${questionId}`);
    }

    return {
        success: true,
        isCorrect,
        message: isCorrect ? 'Bonne réponse !' : 'Réponse incorrecte. Réessayez.',
        pointsEarned: isCorrect ? 50 : 0,
        nextQuestionId: isCorrect ? await getNextQuestionId(challengeId, question.order_index) : null
    };
}

async function getNextQuestionId(challengeId, currentIndex) {
    const nextQ = await models.OsintQuestion.findOne({
        where: { challenge_id: challengeId, order_index: currentIndex + 1 }
    });
    return nextQ ? nextQ.id : null;
}

// ============================================
// SOUMISSION DE PREUVE
// ============================================
async function submitProof({ challengeId, teamId, userId, file, description }) {
    if (!teamId) throw new NotTeamMemberError();

    const challenge = await models.Challenge.findByPk(challengeId);
    if (!challenge) throw new NotFoundError('Challenge');

    const osintCfg = await models.OsintConfig.findOne({ where: { challenge_id: challengeId } });
    if (!osintCfg || osintCfg.verification_type !== 'proof_submission') {
        throw new ValidationError([{ field: 'challenge', message: 'Ce challenge n\'accepte pas les soumissions de preuves.' }]);
    }

    // Vérifier si une preuve est déjà en attente pour cette équipe
    const existing = await models.OsintProofSubmission.findOne({
        where: { challenge_id: challengeId, team_id: teamId, status: 'pending' }
    });
    if (existing) {
        throw new ValidationError([{ field: 'proof', message: 'Une preuve est déjà en cours de validation pour ce challenge.' }]);
    }

    const sha256 = createHash('sha256').update(file.buffer).digest('hex');
    const fileName = `${Date.now()}_${file.originalname}`;
    const proofDir = path.join(config.uploads.submissionsDir, 'osint', challengeId, teamId);
    fs.mkdirSync(proofDir, { recursive: true });
    const filePath = path.join(proofDir, fileName);
    fs.writeFileSync(filePath, file.buffer);

    const proof = await models.OsintProofSubmission.create({
        id: generateId(PREFIXES.ATTACHMENT),
        challenge_id: challengeId,
        team_id: teamId,
        user_id: userId,
        file_name: file.originalname,
        file_path: `/uploads/submissions/osint/${challengeId}/${teamId}/${fileName}`,
        mime_type: file.mimetype,
        size_bytes: file.size,
        description: description || null,
        status: 'pending'
    });

    logger.info(`Preuve OSINT soumise: team ${teamId}, challenge ${challengeId}`);

    return {
        success: true,
        message: 'Preuve soumise avec succès. En attente de validation par un administrateur.',
        proofId: proof.id,
        status: 'pending'
    };
}

// ============================================
// REVIEW ADMIN DE PREUVE
// ============================================
async function reviewProof({ proofId, adminUserId, status, reviewNote }) {
    if (!['approved', 'rejected'].includes(status)) {
        throw new ValidationError([{ field: 'status', message: 'Le statut doit être "approved" ou "rejected".' }]);
    }

    const proof = await models.OsintProofSubmission.findByPk(proofId);
    if (!proof) throw new NotFoundError('Preuve introuvable');

    await getSequelize().transaction(async (tx) => {
        await proof.update({
            status,
            admin_review_note: reviewNote || null,
            reviewed_by: adminUserId,
            reviewed_at: new Date()
        }, { transaction: tx });

        if (status === 'approved') {
            // Accorder les points et marquer comme résolu
            await models.Submission.create({
                challenge_id: proof.challenge_id,
                team_id: proof.team_id,
                user_id: proof.user_id,
                flag_submitted: `__OSINT_PROOF_APPROVED__:${proofId}`,
                is_correct: 1,
                points_earned: 100, // Points par défaut pour une preuve validée
                is_first_blood: 0
            }, { transaction: tx });
            
            await scoreboardService.invalidateCache();
        }
    });

    logger.audit(`Preuve OSINT ${status}: proof ${proofId} par admin ${adminUserId}`);
    return { success: true, status };
}

module.exports = {
    verifyQuestionAnswer,
    submitProof,
    reviewProof,
    normalizeText
};