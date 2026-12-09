# Backend automated tests

Run with **`npm test`** in the `backend` folder. It rebuilds a separate test
database from `database/migrations` and `database/seeds`, starts the real
Express app on a free port, and runs every `*.test.js` file with Node's
built-in test runner (no extra packages).

## One-time setup

1. In Neon, create a new **empty** database named e.g. `rio_test`
   (Databases → New database). Its name must contain `test`.
2. Copy its connection string into `backend/.env`:
   ```
   TEST_DATABASE_URL=postgresql://...neon.tech/rio_test?sslmode=require
   ```
   Never use the team database here: `npm test` deletes everything in it.
   The tests refuse to run if the name has no `test` or if it equals `DATABASE_URL`.

Stripe is faked (no Stripe account or network needed); webhook signatures are
checked for real. Secrets are fixed test values set in `tests/helpers/env.js`.

## Commands

| Command | What it does |
|---|---|
| `npm test` | reset the test database, then run all tests |
| `npm run test:unit` | only the quick tests that need no database |
| `npm run test:db` | only reset the test database |

## What is covered

| File | Covers |
|---|---|
| `unit/pricing.test.js` | cents conversion, 50% child price with rounding, quotes |
| `unit/ticketCode.test.js` | signed QR codes: unique, stable, forgeries rejected |
| `api/holds.test.js` | quote from the backend, validation (422), CSRF (403), conflicts (409), idempotency, privacy (404), release, expiry (410) |
| `api/concurrency.test.js` | 10 customers on one seat at once, overlapping selections, the same hold bought in parallel, double clicks: never a double booking (#64) |
| `api/bookings-stripe.test.js` | Stripe checkout, signed webhooks, confirmation and QR ticket, expiry, late payment refund, missed-webhook reconcile, Stripe outage, cancelled screening |
| `api/guest-and-login.test.js` | guest checkout, history needs an account, hold kept through sign-in, sign-in and registration with an expired guest hold |

## Writing a new test

Copy an existing file in `tests/api/`. `tests/helpers/app.js` gives you
`startServer()`, `browser()` (keeps the session cookie and CSRF token like the
frontend), `makeUser(role)`, `upcomingScreening(n)` (use an `n` no other file
uses), `freeSeats()`, `seatStatus()`, `sendWebhook()` and `stripeFake`.
