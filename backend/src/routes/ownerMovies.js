const express = require('express');
const {
  listOwnerMovies,
  searchTmdbMovies,
  importTmdbMovie,
} = require('../controllers/movieController');

const { authenticateUser } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { verifyCsrfToken } = require('../middleware/csrfMiddleware');

const router = express.Router();

router.use(authenticateUser, requireRole('owner'));

router.get('/', listOwnerMovies);
router.get('/tmdb/search', searchTmdbMovies);
router.post('/import', verifyCsrfToken, importTmdbMovie);

module.exports = router;