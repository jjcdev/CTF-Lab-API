module.exports = {
    // Rôles utilisateur
    ROLES: {
        USER: 'user',
        ADMIN: 'admin',
    },

    // Rôles dans une équipe
    TEAM_ROLES: {
        CAPTAIN: 'captain',
        MEMBER: 'member',
    },

    // États du CTF
    CTF_STATES: {
        PAUSED: 'paused',
        RUNNING: 'running',
        FINISHED: 'finished',
    },

    // Statuts de challenge
    CHALLENGE_STATUS: {
        DRAFT: 'draft',
        PUBLISHED: 'published',
        UNPUBLISHED: 'unpublished',
    },

    // Catégories de challenges
    CHALLENGE_CATEGORIES: [
        'web',
        'crypto',
        'forensics',
        'reverse',
        'pwn',
        'misc',
        'osint',
    ],

    // Types de flags
    FLAG_TYPES: {
        STATIC: 'static',
        DYNAMIC: 'dynamic',
    },

    // Générateurs de flags dynamiques
    DYNAMIC_FLAG_GENERATORS: [
        'per_team',
        'per_session',
        'global',
        'time_rotating',
        'sequential',
    ],

    // Statuts de demande d'adhésion
    JOIN_REQUEST_STATUS: {
        PENDING: 'pending',
        APPROVED: 'approved',
        REJECTED: 'rejected',
        CANCELLED: 'cancelled',
        EXPIRED: 'expired',
    },

    // Statuts d'invitation
    INVITATION_STATUS: {
        PENDING: 'pending',
        ACCEPTED: 'accepted',
        REJECTED: 'rejected',
        CANCELLED: 'cancelled',
        EXPIRED: 'expired',
    },

    // Types de notifications
    NOTIFICATION_TYPES: [
        'JOIN_REQUEST_RECEIVED',
        'JOIN_REQUEST_APPROVED',
        'JOIN_REQUEST_REJECTED',
        'INVITATION_RECEIVED',
        'INVITATION_ACCEPTED',
        'INVITATION_REJECTED',
        'CHALLENGE_UNLOCKED',
        'HINT_UNLOCKED',
        'SYSTEM_MESSAGE',
        'TEAM_DISSOLVED',
        'MEMBER_KICKED',
        'CAPTAIN_TRANSFERRED',
    ],

    // Sévérités de notification
    NOTIFICATION_SEVERITY: ['info', 'warning', 'error', 'success'],

    // Types de messages système
    SYSTEM_MESSAGE_DISPLAY_TYPES: ['toast', 'banner', 'modal'],
    SYSTEM_MESSAGE_SEVERITIES: ['info', 'warning', 'error', 'success'],

    // Modes de site
    SITE_MODES: {
        UPLOAD: 'upload',
        CONFIG: 'config',
    },

    // Types MIME autorisés pour uploads
    ALLOWED_MIME_TYPES: {
        avatar: ['image/png', 'image/jpeg', 'image/webp'],
        logo: ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'],
        submission: ['application/pdf', 'text/plain', 'application/zip'],
        webArchive: ['application/zip', 'application/x-zip-compressed'],
        siteFile: [
            'text/html',
            'text/css',
            'application/javascript',
            'image/png',
            'image/jpeg',
            'image/gif',
            'image/svg+xml',
            'application/json',
            'text/plain',
        ],
    },

    // Tailles max uploads (en bytes)
    UPLOAD_LIMITS: {
        avatar: 2 * 1024 * 1024,        // 2 MB
        logo: 5 * 1024 * 1024,          // 5 MB
        submission: 20 * 1024 * 1024,   // 20 MB
        webArchive: 50 * 1024 * 1024,   // 50 MB
        siteFile: 10 * 1024 * 1024,     // 10 MB
    },

    // Durées d'expiration
    EXPIRY: {
        joinRequest: 30 * 60 * 1000,      // 30 minutes
        invitation: 30 * 60 * 1000,       // 30 minutes
        wsToken: 5 * 60,                  // 5 minutes (en secondes)
        flagAccessToken: 60 * 60,         // 1 heure (en secondes)
    },

    // Politiques de mot de passe
    PASSWORD_POLICY: {
        minLength: 8,
        requireUppercase: true,
        requireLowercase: true,
        requireDigit: true,
        requireSpecial: true,
    },

    // Rate limiting par endpoint (requests / window)
    RATE_LIMITS: {
        login: { windowMs: 15 * 60 * 1000, max: 5 },          // 5 / 15 min
        register: { windowMs: 60 * 60 * 1000, max: 3 },       // 3 / heure
        submit: { windowMs: 60 * 1000, max: 10 },             // 10 / minute
        global: { windowMs: 60 * 1000, max: 100 },            // 100 / minute
    },
    TEAM_ACTIVITY_TYPES: {
    TEAM_CREATED: 'TEAM_CREATED',
    TEAM_UPDATED: 'TEAM_UPDATED',
    TEAM_DISSOLVED: 'TEAM_DISSOLVED',
    MEMBER_JOINED: 'MEMBER_JOINED',
    MEMBER_LEFT: 'MEMBER_LEFT',
    MEMBER_KICKED: 'MEMBER_KICKED',
    CAPTAIN_TRANSFERRED: 'CAPTAIN_TRANSFERRED',
},

};