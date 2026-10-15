const express = require('express');
const router = express.Router();

router.get('/', (req, res) => res.status(501).json({ message: 'Module 13 à venir' }));
router.delete('/:id', (req, res) => res.status(501).json({ message: 'Module 13 à venir' }));
router.post('/:id/force-member', (req, res) => res.status(501).json({ message: 'Module 13 à venir' }));

module.exports = router;