
const express = require('express');
const { listOwnerMovies } = require('../controllers/movieController');
const { authenticateUser } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

const router = express.Router();

router.use(authenticateUser, requireRole('owner'));

router.get('/', listOwnerMovies);

module.exports = router;
