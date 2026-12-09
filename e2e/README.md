# Cypress end-to-end tests

These tests open the real website in a browser and click through it like a
customer: frontend, backend and database together. Stripe is faked, and the
test backend uses the **test database** (`TEST_DATABASE_URL`), never the team
database.

| Test file | What it checks |
|---|---|
| `1-customer-booking.cy.js` | 1 adult + 1 child, 2 seats, backend price quote and countdown; guest pays on (fake) Stripe, confirmed booking with QR ticket |
| `2-seat-conflicts.cy.js` | a seat someone else holds is disabled; if someone takes your seat first, Continue shows "no longer available" (409) |
| `3-catalogue.cy.js` | home page lists movies from the database; a movie page shows its screenings |

## One-time setup

1. `backend/.env` has `TEST_DATABASE_URL` (see `backend/tests/README.md`).
2. `frontend/.env.local` uses API mode with customer booking on:
   ```
   VITE_API_BASE_URL=/api/v1
   VITE_DATA_MODE=api
   VITE_AUTH_MODE=api
   VITE_STAFF_MODE=api
   VITE_BOOKING_MODE=api
   VITE_API_CUSTOMER_BOOKING=true
   ```
3. Install Cypress (downloads it once, takes a few minutes):
   ```
   cd e2e
   npm install
   ```

## Running the tests (3 terminals)

Stop your normal backend first: the test backend uses the same port (5000).

| Terminal | Folder | Command |
|---|---|---|
| 1 | `backend` | `npm run e2e:server` (resets the test database, then starts the test backend) |
| 2 | `frontend` | `npm run dev` |
| 3 | `e2e` | `npm run cy:open` (opens the Cypress window; click a test file to watch it run) |

`npm run cy:run` runs all tests without the window and prints a summary.
Restart terminal 1 to start again from a fresh test database.

## Notes

- `backend/tests/e2e-server.js` adds test-only helpers under `/__e2e`
  (find a free screening, let "another customer" hold a seat, "pay" on Stripe).
  It is only started by `npm run e2e:server` and is never part of the real backend.
- If Zainab changes a button text or label, update the matching line in the
  test file (texts are matched exactly, e.g. `Continue to checkout`).
