class AppError extends Error {
    constructor(code, status, message, details = null) {
        super(message);
        this.name = this.constructor.name;
        this.code = code;
        this.status = status;
        this.details = details;
        Error.captureStackTrace(this, this.constructor);
    }

    toJSON() {
        return {
            code: this.code,
            status: this.status,
            message: this.message,
            details: this.details,
        };
    }
}

class NotFoundError extends AppError {
    constructor(resource = 'Ressource') {
        super('NOT_FOUND', 404, `${resource} introuvable.`);
    }
}

class ValidationError extends AppError {
    constructor(details = []) {
        super('VALIDATION_ERROR', 400, 'Les données fournies sont invalides.', details);
    }
}

class AuthInvalidCredentialsError extends AppError {
    constructor() {
        super('AUTH_INVALID_CREDENTIALS', 401, 'Identifiants incorrects.');
    }
}

class AuthTokenExpiredError extends AppError { // <-- AJOUTÉ
    constructor() {
        super('AUTH_TOKEN_EXPIRED', 401, 'Votre session a expiré. Veuillez vous reconnecter.');
    }
}

class AuthWeakPasswordError extends AppError {
    constructor(details = []) {
        super('AUTH_WEAK_PASSWORD', 422, 'Le mot de passe ne respecte pas la politique de sécurité.', details);
    }
}

class AuthAccountLockedError extends AppError {
    constructor(retryAfterSeconds = 900) {
        super('AUTH_ACCOUNT_LOCKED', 429, `Compte temporairement verrouillé. Réessayez dans ${Math.ceil(retryAfterSeconds / 60)} minutes.`);
        this.retryAfterSeconds = retryAfterSeconds;
    }
}

class AuthRefreshInvalidError extends AppError {
    constructor() {
        super('AUTH_REFRESH_INVALID', 401, 'Session compromise. Reconnectez-vous.');
    }
}

class UsernameTakenError extends AppError {
    constructor() {
        super('USERNAME_TAKEN', 409, 'Ce nom d\'utilisateur est déjà pris.');
    }
}

class EmailTakenError extends AppError {
    constructor() {
        super('EMAIL_TAKEN', 409, 'Cette adresse email est déjà utilisée.');
    }
}

class RegistrationClosedError extends AppError {
    constructor() {
        super('REGISTRATION_CLOSED', 403, 'Les inscriptions sont actuellement closes.');
    }
}

class MultiAccountDetectedError extends AppError {
    constructor() {
        super('MULTI_ACCOUNT_DETECTED', 409, 'Cette machine est déjà associée à un autre compte.');
    }
}

class AlreadyInTeamError extends AppError {
    constructor() {
        super('ALREADY_IN_TEAM', 409, 'Vous êtes déjà membre d\'une équipe.');
    }
}

class TeamNameTakenError extends AppError {
    constructor() {
        super('TEAM_NAME_TAKEN', 409, 'Ce nom d\'équipe est déjà utilisé.');
    }
}

class TeamFullError extends AppError {
    constructor() {
        super('TEAM_FULL', 409, 'Le nombre maximum de membres est atteint.');
    }
}

class NotTeamMemberError extends AppError {
    constructor() {
        super('NOT_TEAM_MEMBER', 403, 'Vous devez être membre d\'une équipe.');
    }
}

class NotTeamCaptainError extends AppError {
    constructor() {
        super('NOT_TEAM_CAPTAIN', 403, 'Seul le capitaine peut effectuer cette action.');
    }
}

class CaptainCannotLeaveError extends AppError {
    constructor() {
        super('CAPTAIN_CANNOT_LEAVE', 409, 'Transférez le rôle de capitaine avant de quitter l\'équipe.');
    }
}

class ForbiddenAdminOnlyError extends AppError {
    constructor() {
        super('FORBIDDEN_ADMIN_ONLY', 403, 'Cette action nécessite les droits administrateur.');
    }
}

class JoinRequestAlreadyDecidedError extends AppError {
    constructor() {
        super('JOIN_REQUEST_ALREADY_DECIDED', 409, 'Cette demande a déjà été traitée.');
    }
}

class JoinRequestExpiredError extends AppError {
    constructor() {
        super('JOIN_REQUEST_EXPIRED', 410, 'Cette demande d\'adhésion a expiré.');
    }
}

class InvitationExpiredError extends AppError {
    constructor() {
        super('INVITATION_EXPIRED', 410, 'Cette invitation a expiré.');
    }
}

class ChallengeLockedError extends AppError {
    constructor() {
        super('CHALLENGE_LOCKED', 403, 'Ce challenge est verrouillé.');
    }
}

class ChallengeCompositionLockedError extends AppError {
    constructor() {
        super('CHALLENGE_COMPOSITION_LOCKED', 403, 'La composition de l\'équipe est verrouillée pour ce challenge.');
    }
}

class ChallengeNotStartedError extends AppError {
    constructor() {
        super('CHALLENGE_NOT_STARTED', 403, 'Vous devez d\'abord démarrer ce challenge.');
    }
}

class HintLockedError extends AppError {
    constructor() {
        super('HINT_LOCKED', 403, 'Cet indice est verrouillé.');
    }
}

class HintAlreadyUnlockedError extends AppError {
    constructor() {
        super('HINT_ALREADY_UNLOCKED', 409, 'Cet indice est déjà débloqué.');
    }
}

class FlagIncorrectError extends AppError {
    constructor(attemptsRemaining = 0) {
        super('FLAG_INCORRECT', 400, `Flag incorrect. Il vous reste ${attemptsRemaining} tentative(s).`);
    }
}

class AttemptsExhaustedError extends AppError {
    constructor() {
        super('ATTEMPTS_EXHAUSTED', 429, 'Votre équipe a épuisé ses tentatives pour ce challenge.');
    }
}

class RateLimitedError extends AppError {
    constructor(retryAfterSeconds = 60) {
        super('RATE_LIMITED', 429, 'Trop de requêtes. Veuillez patienter.');
        this.retryAfterSeconds = retryAfterSeconds;
    }
}

class CtfPausedError extends AppError {
    constructor() {
        super('CTF_PAUSED', 503, 'La compétition est temporairement suspendue.');
    }
}

class CtfFinishedError extends AppError {
    constructor() {
        super('CTF_FINISHED', 503, 'La compétition est terminée.');
    }
}

class MaintenanceModeError extends AppError {
    constructor() {
        super('MAINTENANCE_MODE', 503, 'La plateforme est en maintenance.');
    }
}

class FileTooLargeError extends AppError {
    constructor() {
        super('FILE_TOO_LARGE', 413, 'Le fichier dépasse la taille maximale autorisée.');
    }
}

class ZipSlipDetectedError extends AppError {
    constructor() {
        super('ZIP_SLIP_DETECTED', 400, 'L\'archive contient des chemins invalides.');
    }
}

class InternalError extends AppError {
    constructor(message = 'Une erreur interne est survenue.') {
        super('INTERNAL_ERROR', 500, message);
    }
}

module.exports = {
    AppError,
    NotFoundError,
    ValidationError,
    AuthInvalidCredentialsError,
    AuthTokenExpiredError, // <-- Exporté
    AuthWeakPasswordError,
    AuthAccountLockedError,
    AuthRefreshInvalidError,
    UsernameTakenError,
    EmailTakenError,
    RegistrationClosedError,
    MultiAccountDetectedError,
    AlreadyInTeamError,
    TeamNameTakenError,
    TeamFullError,
    NotTeamMemberError,
    NotTeamCaptainError,
    CaptainCannotLeaveError,
    ForbiddenAdminOnlyError,
    JoinRequestAlreadyDecidedError,
    JoinRequestExpiredError,
    InvitationExpiredError,
    ChallengeLockedError,
    ChallengeCompositionLockedError,
    ChallengeNotStartedError,
    HintLockedError,
    HintAlreadyUnlockedError,
    FlagIncorrectError,
    AttemptsExhaustedError,
    RateLimitedError,
    CtfPausedError,
    CtfFinishedError,
    MaintenanceModeError,
    FileTooLargeError,
    ZipSlipDetectedError,
    InternalError,
};