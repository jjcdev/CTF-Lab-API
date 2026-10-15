const express = require('express');
const router = express.Router();

// GET /api/v1/teams
router.get('/', (req, res) => {
    res.status(501).json({ message: 'Module 5 — Équipes à venir' });
});

// GET /api/v1/teams/search
router.get('/search', (req, res) => {
    res.status(501).json({ message: 'Module 5 à venir' });
});

// GET /api/v1/teams/:id
router.get('/:id', (req, res) => {
    res.status(501).json({ message: 'Module 5 à venir' });
});

// POST /api/v1/teams
router.post('/', (req, res) => {
    res.status(501).json({ message: 'Module 5 à venir' });
});

// GET /api/v1/teams/me
router.get('/me', (req, res) => {
    res.status(501).json({ message: 'Module 5 à venir' });
});

// PUT /api/v1/teams/me
router.put('/me', (req, res) => {
    res.status(501).json({ message: 'Module 5 à venir' });
});

// POST /api/v1/teams/leave
router.post('/leave', (req, res) => {
    res.status(501).json({ message: 'Module 5 à venir' });
});

// POST /api/v1/teams/me/transfer-captain
router.post('/me/transfer-captain', (req, res) => {
    res.status(501).json({ message: 'Module 5 à venir' });
});

// DELETE /api/v1/teams/me/members/:userId
router.delete('/me/members/:userId', (req, res) => {
    res.status(501).json({ message: 'Module 5 à venir' });
});

// DELETE /api/v1/teams/me
router.delete('/me', (req, res) => {
    res.status(501).json({ message: 'Module 5 à venir' });
});

// GET /api/v1/teams/me/activity
router.get('/me/activity', (req, res) => {
    res.status(501).json({ message: 'Module 5 à venir' });
});

// POST /api/v1/teams/join
router.post('/join', (req, res) => {
    res.status(501).json({ message: 'Module 5 à venir' });
});

module.exports = router;