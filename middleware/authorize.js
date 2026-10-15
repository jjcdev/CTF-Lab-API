const {
    ForbiddenAdminOnlyError,
    NotTeamCaptainError,
    NotTeamMemberError,
} = require('../lib/errors');

/**
 * Exige un rôle global spécifique
 * @param  {...string} roles - 'user' | 'admin'
 */
function requireRole(...roles) {
    return (req, res, next) => {
        if (!req.user) {
            return next(new ForbiddenAdminOnlyError());
        }

        if (!roles.includes(req.user.role)) {
            return next(new ForbiddenAdminOnlyError());
        }

        next();
    };
}

/**
 * Exige que l'utilisateur soit admin
 */
const requireAdmin = requireRole('admin');

/**
 * Exige que l'utilisateur soit membre d'une équipe
 */
function requireTeamMember(req, res, next) {
    if (!req.user || !req.user.teamId) {
        return next(new NotTeamMemberError());
    }
    next();
}

/**
 * Exige que l'utilisateur soit capitaine de son équipe
 */
function requireTeamCaptain(req, res, next) {
    if (!req.user || !req.user.teamId) {
        return next(new NotTeamMemberError());
    }
    if (req.user.teamRole !== 'captain') {
        return next(new NotTeamCaptainError());
    }
    next();
}

/**
 * Exige que l'utilisateur soit admin OU capitaine
 */
function requireAdminOrCaptain(req, res, next) {
    if (!req.user) {
        return next(new ForbiddenAdminOnlyError());
    }
    if (req.user.role === 'admin' || req.user.teamRole === 'captain') {
        return next();
    }
    return next(new NotTeamCaptainError());
}

module.exports = {
    requireRole,
    requireAdmin,
    requireTeamMember,
    requireTeamCaptain,
    requireAdminOrCaptain,
};