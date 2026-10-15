const { initDatabase } = require('../config/database');

// Import des modèles
const User = require('./User');
const Team = require('./Team');
const TeamMember = require('./TeamMember');
const JoinRequest = require('./JoinRequest');
const Invitation = require('./Invitation');
const TeamActivity = require('./TeamActivity');
const Challenge = require('./Challenge');
const ChallengeHint = require('./ChallengeHint');
const ChallengeAttachment = require('./ChallengeAttachment');
const Submission = require('./Submission');
const HintUnlock = require('./HintUnlock');
const ChallengeStart = require('./ChallengeStart');
const ChallengeSubmission = require('./ChallengeSubmission');
const Notification = require('./Notification');
const SystemMessage = require('./SystemMessage');
const SecurityLog = require('./SecurityLog');
const AuditLog = require('./AuditLog');
const BannedMac = require('./BannedMac');
const RefreshToken = require('./RefreshToken');
const Setting = require('./Setting');
const SiteTemplate = require('./SiteTemplate');
const Site = require('./Site');
const SiteConfig = require('./SiteConfig');
const SiteFile = require('./SiteFile');
const SiteDeployment = require('./SiteDeployment');
const FlagAccessToken = require('./FlagAccessToken');
const DynamicFlag = require('./DynamicFlag');
const AdminModification = require('./AdminModification');
const ChallengeStart = require('./ChallengeStart');
const ChallengeSubmission = require('./ChallengeSubmission');

// ============================================
// ASSOCIATIONS
// ============================================

// User ↔ Team (via TeamMember)
User.belongsToMany(Team, { 
    through: TeamMember, 
    foreignKey: 'user_id', 
    otherKey: 'team_id',
    as: 'teams'
});
Team.belongsToMany(User, { 
    through: TeamMember, 
    foreignKey: 'team_id', 
    otherKey: 'user_id',
    as: 'members'
});

// Team ↔ User (captain)
Team.belongsTo(User, { foreignKey: 'captain_id', as: 'captain' });
User.hasMany(Team, { foreignKey: 'captain_id', as: 'captainedTeams' });

// TeamMember
TeamMember.belongsTo(Team, { foreignKey: 'team_id' });
TeamMember.belongsTo(User, { foreignKey: 'user_id' });

// JoinRequest
JoinRequest.belongsTo(Team, { foreignKey: 'team_id' });
JoinRequest.belongsTo(User, { foreignKey: 'requester_id', as: 'requester' });
JoinRequest.belongsTo(User, { foreignKey: 'decided_by', as: 'decider' });
Team.hasMany(JoinRequest, { foreignKey: 'team_id', as: 'joinRequests' });
User.hasMany(JoinRequest, { foreignKey: 'requester_id', as: 'joinRequests' });

// Invitation
Invitation.belongsTo(Team, { foreignKey: 'team_id' });
Invitation.belongsTo(User, { foreignKey: 'inviter_id', as: 'inviter' });
Invitation.belongsTo(User, { foreignKey: 'target_user_id', as: 'targetUser' });
Team.hasMany(Invitation, { foreignKey: 'team_id', as: 'invitations' });
User.hasMany(Invitation, { foreignKey: 'target_user_id', as: 'receivedInvitations' });

// associations
TeamActivity.belongsTo(Team, { foreignKey: 'team_id' });
TeamActivity.belongsTo(User, { foreignKey: 'actor_id', as: 'actor' });
Team.hasMany(TeamActivity, { foreignKey: 'team_id', as: 'activities' });

// Challenge ↔ ChallengeHint
Challenge.hasMany(ChallengeHint, { foreignKey: 'challenge_id', as: 'hints' });
ChallengeHint.belongsTo(Challenge, { foreignKey: 'challenge_id' });

// Challenge ↔ ChallengeAttachment
Challenge.hasMany(ChallengeAttachment, { foreignKey: 'challenge_id', as: 'attachments' });
ChallengeAttachment.belongsTo(Challenge, { foreignKey: 'challenge_id' });

// Submission
Submission.belongsTo(Challenge, { foreignKey: 'challenge_id' });
Submission.belongsTo(Team, { foreignKey: 'team_id' });
Submission.belongsTo(User, { foreignKey: 'user_id', as: 'submitter' });
Challenge.hasMany(Submission, { foreignKey: 'challenge_id', as: 'submissions' });
Team.hasMany(Submission, { foreignKey: 'team_id', as: 'submissions' });
User.hasMany(Submission, { foreignKey: 'user_id', as: 'submissions' });

// HintUnlock
HintUnlock.belongsTo(ChallengeHint, { foreignKey: 'hint_id' });
HintUnlock.belongsTo(Team, { foreignKey: 'team_id' });
HintUnlock.belongsTo(User, { foreignKey: 'user_id', as: 'unlocker' });
ChallengeHint.hasMany(HintUnlock, { foreignKey: 'hint_id', as: 'unlocks' });
Team.hasMany(HintUnlock, { foreignKey: 'team_id', as: 'hintUnlocks' });

// ChallengeStart
ChallengeStart.belongsTo(Challenge, { foreignKey: 'challenge_id' });
ChallengeStart.belongsTo(Team, { foreignKey: 'team_id' });
ChallengeStart.belongsTo(User, { foreignKey: 'started_by', as: 'starter' });
Challenge.hasMany(ChallengeStart, { foreignKey: 'challenge_id', as: 'starts' });
Team.hasMany(ChallengeStart, { foreignKey: 'team_id', as: 'challengeStarts' });

// ChallengeSubmission (rendus fichiers)
ChallengeSubmission.belongsTo(Challenge, { foreignKey: 'challenge_id' });
ChallengeSubmission.belongsTo(Team, { foreignKey: 'team_id' });
ChallengeSubmission.belongsTo(User, { foreignKey: 'user_id', as: 'uploader' });
Challenge.hasMany(ChallengeSubmission, { foreignKey: 'challenge_id', as: 'fileSubmissions' });
Team.hasMany(ChallengeSubmission, { foreignKey: 'team_id', as: 'fileSubmissions' });

// Notification
Notification.belongsTo(User, { foreignKey: 'user_id' });
User.hasMany(Notification, { foreignKey: 'user_id', as: 'notifications' });

// SystemMessage
SystemMessage.belongsTo(User, { foreignKey: 'created_by', as: 'creator' });

// SecurityLog
SecurityLog.belongsTo(Team, { foreignKey: 'team_id' });
SecurityLog.belongsTo(User, { foreignKey: 'user_id', as: 'relatedUser' });
SecurityLog.belongsTo(User, { foreignKey: 'resolved_by', as: 'resolver' });

// AuditLog
AuditLog.belongsTo(User, { foreignKey: 'actor_id', as: 'actor' });

// BannedMac
BannedMac.belongsTo(User, { foreignKey: 'banned_by', as: 'banner' });

// RefreshToken
RefreshToken.belongsTo(User, { foreignKey: 'user_id' });
User.hasMany(RefreshToken, { foreignKey: 'user_id', as: 'refreshTokens' });

// Site ↔ SiteTemplate
Site.belongsTo(SiteTemplate, { foreignKey: 'template_id', as: 'template' });
SiteTemplate.hasMany(Site, { foreignKey: 'template_id', as: 'sites' });

// Site ↔ SiteConfig (1:1)
Site.hasOne(SiteConfig, { foreignKey: 'site_id', as: 'config' });
SiteConfig.belongsTo(Site, { foreignKey: 'site_id' });

// Site ↔ SiteFile
Site.hasMany(SiteFile, { foreignKey: 'site_id', as: 'files' });
SiteFile.belongsTo(Site, { foreignKey: 'site_id' });

// SiteDeployment
SiteDeployment.belongsTo(Site, { foreignKey: 'site_id' });
Site.hasMany(SiteDeployment, { foreignKey: 'site_id', as: 'deployments' });

// FlagAccessToken
FlagAccessToken.belongsTo(Team, { foreignKey: 'team_id' });
FlagAccessToken.belongsTo(Challenge, { foreignKey: 'challenge_id' });
FlagAccessToken.belongsTo(Site, { foreignKey: 'site_id' });
Team.hasMany(FlagAccessToken, { foreignKey: 'team_id', as: 'flagTokens' });
Challenge.hasMany(FlagAccessToken, { foreignKey: 'challenge_id', as: 'flagTokens' });

// DynamicFlag
DynamicFlag.belongsTo(Challenge, { foreignKey: 'challenge_id' });
DynamicFlag.belongsTo(Team, { foreignKey: 'team_id' });
Challenge.hasMany(DynamicFlag, { foreignKey: 'challenge_id', as: 'dynamicFlags' });
Team.hasMany(DynamicFlag, { foreignKey: 'team_id', as: 'dynamicFlags' });

// AdminModification
AdminModification.belongsTo(User, { foreignKey: 'admin_user_id', as: 'admin' });

// ============================================
// EXPORT
// ============================================
module.exports = {
    User,
    Team,
    TeamMember,
    JoinRequest,
    Invitation,
    TeamActivity,
    Challenge,
    ChallengeHint,
    ChallengeAttachment,
    Submission,
    HintUnlock,
    ChallengeStart,
    ChallengeSubmission,
    Notification,
    SystemMessage,
    SecurityLog,
    AuditLog,
    BannedMac,
    RefreshToken,
    Setting,
    SiteTemplate,
    Site,
    SiteConfig,
    SiteFile,
    SiteDeployment,
    FlagAccessToken,
    DynamicFlag,
    AdminModification,
    ChallengeSubmission
};