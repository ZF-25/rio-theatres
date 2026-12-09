const movieService = require('../services/movieService');
const cinemaService = require('../services/cinemaService');
const genreService = require('../services/genreService');
const { notFound, validationError, httpError  } = require('../utils/httpError');
const { pathId, filterId, pagination, searchText } = require('../utils/validate');
const { sendData, sendList } = require('../utils/respond');
const tmdbService = require('../services/tmdbService');
const movieImportService = require('../services/movieImportService');

// GET /movies?cinemaId=&search=&genreId=&page=&pageSize=
async function listMovies(req, res) {
  const cinemaId = filterId(req.query.cinemaId, 'cinemaId');
  const genreId = filterId(req.query.genreId, 'genreId');
  const search = searchText(req.query.search);
  const page = pagination(req.query);

  // Unknown resource IDs in filters are 422 (contract section 4).
  if (cinemaId && !(await cinemaService.cinemaExists(cinemaId))) {
    throw validationError('cinemaId', 'Unknown cinema.');
  }
  if (genreId !== undefined && !(await genreService.genreExists(genreId))) {
    throw validationError('genreId', 'Unknown genre.');
  }

 const { items, totalItems } = await movieService.listMovies({
  cinemaId,
  search,
  genreId,
  ...page
});
  sendList(res, items, { ...page, totalItems });
}

 // GET /owner/movies?search=&page=&pageSize=
async function listOwnerMovies(req, res) {
  const search = searchText(req.query.search);
  const page = pagination(req.query);

  const { items, totalItems } = await movieService.listOwnerMovies({
    search,
    ...page,
  });

  sendList(res, items, { ...page, totalItems });
}
// GET /owner/movies/tmdb/search?query=&page=
async function searchTmdbMovies(req, res) {
  const query = req.query.query;

  if (typeof query !== 'string' || !query.trim()) {
    throw validationError('query', 'Enter a movie title.');
  }

  if (query.trim().length > 100) {
    throw validationError('query', 'Use at most 100 characters.');
  }

  const page = pagination({
    page: req.query.page,
    pageSize: '20',
  });

  try {
    const result = await tmdbService.searchMovies(query.trim(), page.page);

    sendList(res, result.items, {
      page: result.page,
      pageSize: 20,
      totalItems: result.totalItems,
    });
  } catch (error) {
    if (error.rateLimited) {
      throw httpError(503, 'TMDB_RATE_LIMITED', 'TMDB search is temporarily unavailable.');
    }

    console.error('TMDB search failed:', error.message);
    throw httpError(502, 'TMDB_UNAVAILABLE', 'Could not retrieve movies from TMDB.');
  }
}
// POST /owner/movies/import
async function importTmdbMovie(req, res) {
  let tmdbId;

  try {
    tmdbId = movieImportService.parseTmdbId(req.body?.tmdbId);
  } catch {
    throw validationError('tmdbId', 'Enter a valid TMDB movie ID.');
  }

  let result;

  try {
    result = await movieImportService.importMovie(tmdbId);
  } catch (error) {
    if (error.rateLimited) {
      throw httpError(503, 'TMDB_RATE_LIMITED', 'TMDB is temporarily unavailable.');
    }

    console.error('TMDB import failed:', error.message);
    throw httpError(502, 'TMDB_UNAVAILABLE', 'Could not import the movie from TMDB.');
  }

  const imported = result.action === 'created';

  res.status(imported ? 201 : 200).json({
    data: {
      id: String(result.movieId),
      title: result.title,
      durationMinutes: result.durationMinutes,
    },
    imported,
    alreadyImported: !imported,
  });
}

async function getMovie(req, res) {
  const movie = await movieService.getMovie(pathId(req.params.movieId, 'Movie not found'));
  if (!movie) throw notFound('Movie not found');
  sendData(res, movie);
}

module.exports = {
  listMovies,
  listOwnerMovies,
  searchTmdbMovies,
  importTmdbMovie,
  getMovie,
};