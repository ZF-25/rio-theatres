import { useCallback, useState } from "react";
import { useResource } from "../hooks/useResource.js";
import { ownerService, staffMode } from "../services/staff.js";
import AdminMovieImport from "./AdminMovieImport.jsx";
import RequestState from "./RequestState.jsx";

const PAGE_SIZE = 20;

export default function AdminMovies() {
  const [searchInput, setSearchInput] = useState("");
  const [filters, setFilters] = useState({ search: "", page: 1 });
  const [importOpen, setImportOpen] = useState(false);
  const { search, page } = filters;

  const loadMovies = useCallback(
    (signal) =>
      ownerService.listMovies({ search, page, pageSize: PAGE_SIZE }, { signal }),
    [search, page],
  );

  const { data, loading, error, retry } = useResource(loadMovies);

  function handleSearch(event) {
    event.preventDefault();
    setFilters({ search: searchInput.trim(), page: 1 });
  }

  return (
    <section aria-labelledby="admin-movies-heading">
      <h2 id="admin-movies-heading">Manage Movies</h2>

      {(staffMode === "api" || import.meta.env.DEV) && (
        importOpen ? (
          <AdminMovieImport
            searchMovies={ownerService.searchTmdbMovies}
            importMovie={ownerService.importTmdbMovie}
            onImported={retry}
            onClose={() => setImportOpen(false)}
          />
        ) : (
          <button
            type="button"
            className="primary-button"
            onClick={() => setImportOpen(true)}
          >
            Add movie
          </button>
        )
      )}

      <form className="admin-screening-filters" onSubmit={handleSearch}>
        <label>
          Movie title
          <input
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
          />
        </label>
        <button type="submit" className="primary-button">
          Search
        </button>
        <button
          type="button"
          className="secondary-button"
          onClick={() => {
            setSearchInput("");
            setFilters({ search: "", page: 1 });
          }}
          disabled={!searchInput && !search && page === 1}
        >
          Clear search
        </button>
      </form>

      <RequestState
        loading={loading}
        loadingMessage="Loading movies…"
        error={error}
        onRetry={retry}
      />

      {data && (
        <>
          <p role="status">
            {data.meta.totalItems} {data.meta.totalItems === 1 ? "movie" : "movies"} found
          </p>

          {data.data.length === 0 ? (
            <p>{search ? "No movies match your search." : "The catalogue is empty."}</p>
          ) : (
            <div className="admin-table-scroll">
              <table className="admin-table" aria-label="Movie catalogue">
                <thead>
                  <tr>
                    <th scope="col">Title</th>
                    <th scope="col">Runtime</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((movie) => (
                    <tr key={movie.id}>
                      <td>{movie.title}</td>
                      <td>{movie.durationMinutes} min</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {(page > 1 || data.meta.totalPages > 1) && (
            <nav aria-label="Movie catalogue pages">
              <button
                type="button"
                className="secondary-button"
                disabled={page <= 1}
                onClick={() => setFilters({ search, page: page - 1 })}
              >
                Previous
              </button>
              {" "}Page {page}{" "}
              <button
                type="button"
                className="secondary-button"
                disabled={page >= data.meta.totalPages}
                onClick={() => setFilters({ search, page: page + 1 })}
              >
                Next
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
