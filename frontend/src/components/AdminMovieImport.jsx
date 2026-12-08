import { useState } from "react";

const sampleMovies = [
  { tmdbId: 70160, title: "The Hunger Games", releaseYear: 2012 },
  { tmdbId: 101299, title: "The Hunger Games: Catching Fire", releaseYear: 2013 },
  { tmdbId: 767, title: "Harry Potter and the Half-Blood Prince", releaseYear: 2009 },
];

async function previewSearch({ query }) {
  const term = query.toLowerCase();
  const data = sampleMovies.filter((movie) =>
    movie.title.toLowerCase().includes(term),
  );
  return { data, meta: { page: 1, totalPages: data.length ? 1 : 0 } };
}

export default function AdminMovieImport({
  searchMovies = previewSearch,
  importMovie,
  onImported,
  onClose,
}) {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [previewImports, setPreviewImports] = useState([]);

  async function handleSearch(event) {
    event.preventDefault();
    void loadPage(query.trim(), 1);
  }

  async function loadPage(term, page) {
    if (!term || busy) return;

    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { data, meta } = await searchMovies({ query: term, page });
      setResult({ movies: data, meta, term });
    } catch (requestError) {
      setError(requestError?.message || "Movie search failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleImport(movie) {
    if (busy) return;

    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (!importMovie) {
        const alreadyImported = previewImports.includes(movie.tmdbId);
        if (!alreadyImported) {
          setPreviewImports((previous) => [...previous, movie.tmdbId]);
        }
        setMessage(
          alreadyImported
            ? `Preview: ${movie.title} is already in the catalogue.`
            : `Preview: ${movie.title} was imported.`,
        );
        return;
      }

      const result = await importMovie(movie.tmdbId);
      setMessage(
        result.alreadyImported
          ? `${result.data.title} is already in the catalogue.`
          : `${result.data.title} was imported.`,
      );
      onImported?.();
    } catch (requestError) {
      setError(requestError?.message || "Import failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const results = result?.movies;
  const page = result?.meta.page ?? 1;
  const totalPages = result?.meta.totalPages ?? 0;

  return (
    <section aria-labelledby="admin-movie-import-heading" aria-busy={busy}>
      <h3 id="admin-movie-import-heading">Import from TMDB</h3>

      {!importMovie && (
        <p>Preview mode. Searches use sample movies and imports are simulated.</p>
      )}

      <form className="admin-screening-filters" onSubmit={handleSearch}>
        <label>
          Movie title
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            disabled={busy}
            maxLength={100}
            required
          />
        </label>
        <button type="submit" className="primary-button" disabled={busy || !query.trim()}>
          Search TMDB
        </button>
        <button type="button" className="secondary-button" onClick={onClose} disabled={busy}>
          Close
        </button>
      </form>

      {busy && <p role="status">Working…</p>}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {result && <p>Results for “{result.term}”</p>}
      {results?.length === 0 && <p>No movies match your search.</p>}

      {results?.length > 0 && (
        <div className="admin-table-scroll">
          <table className="admin-table" aria-label="TMDB search results">
            <thead>
              <tr>
                <th scope="col">Movie</th>
                <th scope="col">Release year</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              {results.map((movie) => (
                <tr key={movie.tmdbId}>
                  <td>
                    {movie.posterUrl && (
                      <img src={movie.posterUrl} alt="" width={48} loading="lazy" />
                    )}
                    {" "}{movie.title}
                  </td>
                  <td>{movie.releaseYear ?? "Unknown"}</td>
                  <td>
                    <button
                      type="button"
                      className="secondary-button"
                      aria-label={`Import ${movie.title}`}
                      disabled={busy}
                      onClick={() => handleImport(movie)}
                    >
                      Import
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(page > 1 || totalPages > 1) && (
        <nav aria-label="TMDB search pages">
          <button
            type="button"
            className="secondary-button"
            disabled={busy || page <= 1}
            onClick={() => loadPage(result.term, page - 1)}
          >
            Previous
          </button>
          {" "}Page {page}{" "}
          <button
            type="button"
            className="secondary-button"
            disabled={busy || page >= totalPages}
            onClick={() => loadPage(result.term, page + 1)}
          >
            Next
          </button>
        </nav>
      )}
    </section>
  );
}
