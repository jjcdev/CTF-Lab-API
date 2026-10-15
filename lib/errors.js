/**
 * Classe de base pour toutes les erreurs applicatives
 * Format de réponse universel selon la doc API v3.0
 */
class AppError extends Error {
    constructor({
        code = 'INTERNAL_ERROR',
        title = 'Erreur',
        message = 'Une erreur est survenue.',
        statusCode = 500,
        severity = 'error',
        displayType = 'toast',
        details = null,
    } = {}) {
        super(message);
        this.name = this.constructor.name;
        this.code = code;
        this.title = title;
        this.statusCode = statusCode;
        this.severity = severity;
        this.displayType = displayType;
        this.details = details;
        Error.captureStackTrace(this, this.constructor);
    }

    toJSON() {
        return {
            success: false,
            error: {
                code: this.code,
                title: this.title,
                message: this.message,
                severity: this.severity,
                displayType: this.displayType,
                timestamp: new Date().toISOString(),
                ...(this.details && { details: this.details }),
            },
        };
    }
}

// ============================================
// ERREURS D'AUTHENTIFICATION
// ============================================

class AuthTokenExpiredError extends AppError {
    constructor() {
        super({
            code: 'AUTH_TOKEN_EXPIRED',
            title: 'Session expirée',
            message: 'Votre session a expiré. Veuillez vous reconnecter.',
            statusCode: 401,
            severity: 'info',
            displayType: 'toast',
        });
    }
}

class AuthInvalidCredentialsError extends AppError {
    constructor() {
        super({
            code: 'AUTH_INVALID_CREDENTIALS',
            title: 'Identifiants incorrects',
            message: 'Nom d\'utilisateur ou mot de passe incorrect.',
            statusCode: 401,
            severity: 'warning',
            displayType: 'toast',
        });
    }
}

class AuthRefreshInvalidError extends AppError {
    constructor() {
        super({
            code: 'AUTH_REFRESH_INVALID',
            title: 'Session invalide',
            message: 'Votre session n\'est plus valide. Veuillez vous reconnecter.',
            statusCode: 401,
            severity: 'warning',
            displayType: 'modal',
        });
    }
}

class AuthAccountLockedError extends AppError {
    constructor(retryAfterSeconds) {
        super({
            code: 'AUTH_ACCOUNT_LOCKED',
            title: 'Compte temporairement verrouillé',
            message: `Trop de tentatives échouées. Réessayez dans ${retryAfterSeconds} secondes.`,
            statusCode: 429,
            severity: 'warning',
            displayType: 'modal',
            details: { retryAfterSeconds },
        });
    }
}

class AuthWeakPasswordError extends AppError {
    constructor(requirements) {
        super({
            code: 'AUTH_WEAK_PASSWORD',
            title: 'Mot de passe trop faible',
            message: 'Le mot de passe ne respecte pas la politique de sécurité.',
            statusCode: 422,
            severity: 'warning',
            displayType: 'modal',
            details: { requirements },
        });
    }
}

// ============================================
// ERREURS D'AUTORISATION
// ============================================

class ForbiddenAdminOnlyError extends AppError {
    constructor() {
        super({
            code: 'FORBIDDEN_ADMIN_ONLY',
            title: 'Accès refusé',
            message: 'Cette action nécessite les droits administrateur.',
            statusCode: 403,
            severity: 'error',
            displayType: 'modal',
        });
    }
}

class NotTeamCaptainError extends AppError {
    constructor() {
        super({
            code: 'NOT_TEAM_CAPTAIN',
            title: 'Action réservée au capitaine',
            message: 'Seul le capitaine de l\'équipe peut effectuer cette action.',
            statusCode: 403,
            severity: 'warning',
            displayType: 'modal',
        });
    }
}

class NotTeamMemberError extends AppError {
    constructor() {
        super({
            code: 'NOT_TEAM_MEMBER',
            title: 'Hors équipe',
            message: 'Vous devez appartenir à une équipe pour effectuer cette action.',
            statusCode: 403,
            severity: 'warning',
            displayType: 'modal',
        });
    }
}

// ============================================
// ERREURS DE CONFLIT
// ============================================

class AlreadyInTeamError extends AppError {
    constructor() {
        super({
            code: 'ALREADY_IN_TEAM',
            title: 'Déjà dans une équipe',
            message: 'Vous appartenez déjà à une équipe. Quittez-la d\'abord.',
            statusCode: 409,
            severity: 'warning',
            displayType: 'modal',
        });
    }
}

class CaptainCannotLeaveError extends AppError {
    constructor() {
        super({
            code: 'CAPTAIN_CANNOT_LEAVE',
            title: 'Action impossible',
            message: 'Transférez d\'abord le rôle de capitaine avant de quitter.',
            statusCode: 409,
            severity: 'warning',
            displayType: 'modal',
        });
    }
}

class TeamFullError extends AppError {
    constructor() {
        super({
            code: 'TEAM_FULL',
            title: 'Équipe complète',
            message: 'Cette équipe a atteint le nombre maximum de membres.',
            statusCode: 409,
            severity: 'warning',
            displayType: 'toast',
        });
    }
}

class TeamNameTakenError extends AppError {
    constructor() {
        super({
            code: 'TEAM_NAME_TAKEN',
            title: 'Nom indisponible',
            message: 'Ce nom d\'équipe est déjà utilisé.',
            statusCode: 409,
            severity: 'warning',
            displayType: 'toast',
        });
    }
}

class UsernameTakenError extends AppError {
    constructor() {
        super({
            code: 'USERNAME_TAKEN',
            title: 'Pseudo indisponible',
            message: 'Ce nom d\'utilisateur est déjà pris.',
            statusCode: 409,
            severity: 'warning',
            displayType: 'toast',
        });
    }
}

class EmailTakenError extends AppError {
    constructor() {
        super({
            code: 'EMAIL_TAKEN',
            title: 'Email déjà utilisé',
            message: 'Cet email est déjà associé à un compte.',
            statusCode: 409,
            severity: 'warning',
            displayType: 'toast',
        });
    }
}

// ============================================
// ERREURS CHALLENGES
// ============================================

class ChallengeLockedError extends AppError {
    constructor() {
        super({
            code: 'CHALLENGE_LOCKED',
            title: 'Challenge verrouillé',
            message: 'Ce challenge n\'est pas encore accessible.',
            statusCode: 403,
            severity: 'info',
            displayType: 'toast',
        });
    }
}

class ChallengeCompositionLockedError extends AppError {
    constructor() {
        super({
            code: 'CHALLENGE_COMPOSITION_LOCKED',
            title: 'Composition figée',
            message: 'La composition de l\'équipe est verrouillée pour ce challenge.',
            statusCode: 409,
            severity: 'warning',
            displayType: 'modal',
        });
    }
}

class ChallengeNotStartedError extends AppError {
    constructor() {
        super({
            code: 'CHALLENGE_NOT_STARTED',
            title: 'Challenge non démarré',
            message: 'Vous devez démarrer ce challenge avant de soumettre.',
            statusCode: 400,
            severity: 'info',
            displayType: 'toast',
        });
    }
}

class FlagIncorrectError extends AppError {
    constructor(attemptsRemaining) {
        super({
            code: 'FLAG_INCORRECT',
            title: 'Flag incorrect',
            message: 'Le flag soumis est incorrect. Réessayez.',
            statusCode: 400,
            severity: 'info',
            displayType: 'toast',
            details: { attemptsRemaining },
        });
    }
}

class AttemptsExhaustedError extends AppError {
    constructor() {
        super({
            code: 'ATTEMPTS_EXHAUSTED',
            title: 'Tentatives épuisées',
            message: 'Vous avez utilisé toutes vos tentatives pour ce challenge.',
            statusCode: 429,
            severity: 'error',
            displayType: 'modal',
        });
    }
}

// ============================================
// ERREURS HINTS
// ============================================

class HintLockedError extends AppError {
    constructor() {
        super({
            code: 'HINT_LOCKED',
            title: 'Indice verrouillé',
            message: 'Débloquez cet indice pour le consulter.',
            statusCode: 403,
            severity: 'info',
            displayType: 'toast',
        });
    }
}

class HintAlreadyUnlockedError extends AppError {
    constructor() {
        super({
            code: 'HINT_ALREADY_UNLOCKED',
            title: 'Indice déjà débloqué',
            message: 'Vous avez déjà débloqué cet indice.',
            statusCode: 409,
            severity: 'info',
            displayType: 'toast',
        });
    }
}

// ============================================
// ERREURS ÉTAT CTF
// ============================================

class CtfPausedError extends AppError {
    constructor() {
        super({
            code: 'CTF_PAUSED',
            title: 'CTF en pause',
            message: 'La compétition est actuellement en pause.',
            statusCode: 503,
            severity: 'warning',
            displayType: 'banner',
        });
    }
}

class CtfFinishedError extends AppError {
    constructor() {
        super({
            code: 'CTF_FINISHED',
            title: 'CTF terminé',
            message: 'La compétition est terminée. Merci d\'avoir participé !',
            statusCode: 503,
            severity: 'info',
            displayType: 'banner',
        });
    }
}

class MaintenanceModeError extends AppError {
    constructor(message = 'Maintenance en cours') {
        super({
            code: 'MAINTENANCE_MODE',
            title: 'Mode maintenance',
            message,
            statusCode: 503,
            severity: 'warning',
            displayType: 'banner',
        });
    }
}

class RegistrationClosedError extends AppError {
    constructor() {
        super({
            code: 'REGISTRATION_CLOSED',
            title: 'Inscriptions fermées',
            message: 'Les inscriptions sont actuellement fermées.',
            statusCode: 403,
            severity: 'warning',
            displayType: 'modal',
        });
    }
}

// ============================================
// ERREURS SYSTÈME
// ============================================

class SystemDatabaseError extends AppError {
    constructor(details) {
        super({
            code: 'SYSTEM_DATABASE_ERROR',
            title: 'Erreur système critique',
            message: 'Base de données indisponible. Veuillez patienter.',
            statusCode: 500,
            severity: 'critical',
            displayType: 'modal',
            details,
        });
    }
}

class DockerContainerFailureError extends AppError {
    constructor(details) {
        super({
            code: 'DOCKER_CONTAINER_FAILURE',
            title: 'Erreur conteneur',
            message: 'Le conteneur terminal est indisponible.',
            statusCode: 500,
            severity: 'error',
            displayType: 'modal',
            details,
        });
    }
}

class NotFoundError extends AppError {
    constructor(resource = 'Ressource') {
        super({
            code: 'NOT_FOUND',
            title: 'Introuvable',
            message: `${resource} introuvable.`,
            statusCode: 404,
            severity: 'info',
            displayType: 'toast',
        });
    }
}

class ValidationError extends AppError {
    constructor(details) {
        super({
            code: 'VALIDATION_ERROR',
            title: 'Données invalides',
            message: 'Les données fournies sont invalides.',
            statusCode: 400,
            severity: 'warning',
            displayType: 'toast',
            details,
        });
    }
}

class RateLimitedError extends AppError {
    constructor(retryAfterSeconds) {
        super({
            code: 'RATE_LIMITED',
            title: 'Trop de requêtes',
            message: `Veuillez patienter ${retryAfterSeconds} secondes avant de réessayer.`,
            statusCode: 429,
            severity: 'warning',
            displayType: 'toast',
            details: { retryAfterSeconds },
        });
    }
}
// ============================================
// ERREURS DEMANDES D'ADHÉSION
// ============================================

class JoinRequestRateLimitedError extends AppError {
    constructor(retryAfterSeconds) {
        super({
            code: 'JOIN_REQUEST_RATE_LIMITED',
            title: 'Trop de demandes',
            message: `Veuillez patienter ${retryAfterSeconds} secondes avant de soumettre une nouvelle demande.`,
            statusCode: 429,
            severity: 'warning',
            displayType: 'toast',
            details: { retryAfterSeconds },
        });
    }
}

class JoinRequestExpiredError extends AppError {
    constructor() {
        super({
            code: 'JOIN_REQUEST_EXPIRED',
            title: 'Demande expirée',
            message: 'Cette demande d\'adhésion a expiré.',
            statusCode: 410,
            severity: 'info',
            displayType: 'toast',
        });
    }
}

class JoinRequestAlreadyDecidedError extends AppError {
    constructor() {
        super({
            code: 'JOIN_REQUEST_ALREADY_DECIDED',
            title: 'Demande déjà traitée',
            message: 'Cette demande a déjà été approuvée, rejetée ou annulée.',
            statusCode: 409,
            severity: 'warning',
            displayType: 'toast',
        });
    }
}

class InvitationExpiredError extends AppError {
    constructor() {
        super({
            code: 'INVITATION_EXPIRED',
            title: 'Invitation expirée',
            message: 'Cette invitation a expiré.',
            statusCode: 410,
            severity: 'info',
            displayType: 'toast',
        });
    }
}

module.exports = {
    AppError,
    // Auth
    AuthTokenExpiredError,
    AuthInvalidCredentialsError,
    AuthRefreshInvalidError,
    AuthAccountLockedError,
    AuthWeakPasswordError,
    // Authorization
    ForbiddenAdminOnlyError,
    NotTeamCaptainError,
    NotTeamMemberError,
    // Conflicts
    AlreadyInTeamError,
    CaptainCannotLeaveError,
    TeamFullError,
    TeamNameTakenError,
    UsernameTakenError,
    EmailTakenError,
    // Challenges
    ChallengeLockedError,
    ChallengeCompositionLockedError,
    ChallengeNotStartedError,
    FlagIncorrectError,
    AttemptsExhaustedError,
    // Hints
    HintLockedError,
    HintAlreadyUnlockedError,
    // CTF State
    CtfPausedError,
    CtfFinishedError,
    MaintenanceModeError,
    RegistrationClosedError,
    // System
    SystemDatabaseError,
    DockerContainerFailureError,
    NotFoundError,
    ValidationError,
    RateLimitedError,

    JoinRequestRateLimitedError,
    JoinRequestExpiredError,
    JoinRequestAlreadyDecidedError,
    InvitationExpiredError
};