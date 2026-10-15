const { ForbiddenAdminOnlyError, NotTeamCaptainError, NotTeamMemberError } = require('../lib/errors');

function requireRole(...roles) {
    return (req, res, next) => {
        if (!req.user || !roles.includes(req.user.role)) return next(new ForbiddenAdminOnlyError());
        next();
    };
}

const requireAdmin = requireRole('admin');

function requireTeamMember(req, res, next) {
    if (!req.user || !req.user.teamId) return next(new NotTeamMemberError());
    next();
}

function requireTeamCaptain(req, res, next) {
    if (!req.user || !req.user.teamId) return next(new NotTeamMemberError());
    if (req.user.teamRole !== 'captain') return next(new NotTeamCaptainError());
    next();
}

function requireAdminOrCaptain(req, res, next) {
    if (!req.user) return next(new ForbiddenAdminOnlyError());
    if (req.user.role === 'admin' || req.user.teamRole === 'captain') return next();
    return next(new NotTeamCaptainError());
}

module.exports = { requireRole, requireAdmin, requireTeamMember, requireTeamCaptain, requireAdminOrCaptain };