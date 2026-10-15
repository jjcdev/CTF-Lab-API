const express = require('express');
const router = express.Router();
const models = require('../models');
const { optionalAuth } = require('../middleware/authenticate');

// =====================================================================
// GET /api/v1/system/messages (filtrage par targetAudience)
// =====================================================================
router.get('/messages', optionalAuth, async (req, res, next) => {
    try {
        const messages = await models.SystemMessage.findAll({
            order: [['created_at', 'DESC']],
            limit: 20,
        });

        // Filtrer selon targetAudience
        const filtered = messages.filter(m => {
            const audience = m.target_audience || 'all';
            
            if (audience === 'all') return true;
            
            // Pas d'utilisateur connecté → ne voir que "all"
            if (!req.user) return false;
            
            // team:team-01
            if (audience.startsWith('team:')) {
                const targetTeamId = audience.substring(5);
                return req.user.teamId === targetTeamId;
            }
            
            // user:u-101
            if (audience.startsWith('user:')) {
                const targetUserId = audience.substring(5);
                return req.user.id === targetUserId;
            }
            
            return false;
        });

        const result = filtered.map(m => ({
            id: m.id,
            title: m.title,
            message: m.message,
            severity: m.severity,
            displayType: m.display_type,
            isDismissible: m.is_dismissible,
            createdAt: m.created_at,
        }));

        res.json({
            success: true,
            systemStatus: 'operational',
            messages: result,
        });
    } catch (err) {
        next(err);
    }
});

module.exports = router;