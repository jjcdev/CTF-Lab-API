const express = require('express');
const router = express.Router();

router.get('/', (req, res) => res.status(501).json({ message: 'Module 13 à venir' }));
router.post('/:id/ban', (req, res) => res.status(501).json({ message: 'Module 13 à venir' }));
router.post('/:id/unban', (req, res) => res.status(501).json({ message: 'Module 13 à venir' }));
router.post('/:id/reset-password', (req, res) => res.status(501).json({ message: 'Module 13 à venir' }));
router.post('/:id/force-logout', (req, res) => res.status(501).json({ message: 'Module 13 à venir' }));

module.exports = router;