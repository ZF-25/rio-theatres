# Rio Theaters

[Open Rio Theaters](https://rio-theaters.onrender.com/) · [Customer login](https://rio-theaters.onrender.com/login) · [Staff login](https://rio-theaters.onrender.com/staff/login)

Rio Theaters is a full-stack cinema booking application for **Oulu and Tampere, Finland**. Customers can find a screening, choose seats, pay through Stripe Checkout and download a QR ticket. Cinema staff use the same application to manage screenings, reservations and the movie catalogue.

**Advanced Web Applications Project** · Oulu University of Applied Sciences (Oamk) · Autumn 2026 · Six weeks · Three students

**Demo payments use the Stripe sandbox.** Use test payment details only. The Render free instance can take a minute to wake up after inactivity.

[Features](#features) · [Architecture](#architecture) · [Local setup](#local-setup) · [Testing](#testing) · [Deployment](#deployment) · [Team](#team)

## Features

| Role                | What you can do                                                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Guest               | Choose a cinema, search by title, filter by genre, compare screenings, select seats and check out without registering.          |
| Registered customer | Sign in, book tickets, revisit **My bookings** and download a confirmed ticket as a PNG.                                        |
| Cashier             | View screenings at the assigned cinema, check availability and create, update or cancel staff reservations.                     |
| Owner               | Monitor daily activity, inspect bookings and seat maps, manage screenings and cashier assignments, and import movies from TMDB. |

The Owner movie search supports pagination and duplicate detection. Imports include the title, runtime, description, poster, genres and Finnish age rating where available. Imported titles enter the local catalogue. An owner can then schedule screenings for them.

### Try a booking

1. Choose **Oulu** or **Tampere** on the homepage and select **Buy tickets**.
2. Open a movie, select a screening and choose the ticket quantities and seats.
3. Review the price and checkout countdown. Enter the contact details for this booking.
4. Complete Stripe Checkout in test mode. Wait for the booking to show **Confirmed**.
5. Download the QR ticket. Registered customers can return to **My bookings** and open **View ticket details**.

Guest access requires the original browser session. Save the booking reference and download the ticket before leaving. The application does not send confirmation emails. Signing in later with the same contact email does not recover a guest purchase.

## Architecture

```mermaid
flowchart LR
    Customer[Customer or staff browser] -->|HTTPS| Web
    subgraph Render [Render Web Service]
        Web[Express] -->|Static assets| UI[React build]
        Web -->|API requests| API[Booking and staff services]
    end
    API -->|SQL| DB[(Neon PostgreSQL)]
    API -->|Create checkout| Stripe[Stripe sandbox]
    Stripe -->|Signed events| Web
    API -->|Movie search and import| TMDB[TMDB]
```

| Layer             | Implementation                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------ |
| Browser           | React 19, React Router 7, Vite 8, JavaScript, CSS and QR code generation                   |
| Server            | Node.js, Express 5, PostgreSQL driver (`pg`), bcrypt and cookie-based sessions             |
| Data              | PostgreSQL on Neon, versioned SQL migrations and seed data                                 |
| External services | Stripe Checkout and signed webhooks for sandbox payments, TMDB for movie search and import |
| Delivery          | GitHub and one Render Node Web Service serving the React build and Express API             |
| Quality checks    | ESLint, Node.js test runner and two Cypress suites                                         |

During development, Vite forwards `/api` requests to Express on port 5000. On Render, Express serves `frontend/dist` and the API from the same origin. Direct visits to React routes such as `/my-bookings` load the application. Unknown API routes return a JSON 404.

### Booking and payment integrity

- **Seat availability** is tracked per screening. A seat hold lasts up to 15 minutes or until the screening starts, whichever comes first. After the customer proceeds to Stripe, the Checkout Session has its own expiry. If another customer takes a seat first, the server returns `409 SEATS_UNAVAILABLE`.
- **Pricing** comes from the screening. The backend calculates totals in euro cents. A child ticket costs half the adult price, rounded to the nearest cent with half cents rounded up.
- **Concurrent requests** are handled with database transactions, seat constraints and idempotency records. Repeated checkout requests and Stripe events are handled without creating duplicate purchases.
- **Payment confirmation** comes from a verified Stripe webhook or a server-side lookup of a pending Checkout Session. The return URL alone cannot confirm payment. Expired sessions release seats. A late successful payment can be refunded if the seats are gone.
- **Access control** uses server-side sessions, role checks and booking ownership checks. The session cookie is HTTP-only, uses SameSite=Lax and is marked Secure in production. The backend verifies CSRF tokens on protected writes and limits login and registration attempts. Confirmed tickets carry a signed QR code.

### Repository guide

| Path                                           | Contents                                                                            |
| ---------------------------------------------- | ----------------------------------------------------------------------------------- |
| [frontend/](frontend/)                         | React pages, components, styles, assets and API clients                             |
| [backend/](backend/)                           | Express entry points, routes, controllers, services and scripts                     |
| [database/migrations/](database/migrations/)   | 12 ordered migrations covering the schema and constraints                           |
| [database/seeds/](database/seeds/)             | Cinema layouts, movie data and example screenings                                   |
| [backend/tests/](backend/tests/)               | Unit, API, concurrency, owner and staff tests                                       |
| [frontend/cypress/e2e/](frontend/cypress/e2e/) | Browser tests using the normal backend and prepared accounts                        |
| [e2e/](e2e/)                                   | Isolated Cypress project using a disposable database and simulated Stripe responses |
| [docs/](docs/)                                 | Earlier integration notes. Use the setup below for the merged release.              |

### API quick reference

Most application routes use the `/api/v1` prefix. The following paths include their full prefixes.

| Purpose                     | Examples                                                                                                                         |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Service and database checks | `GET /health`, `GET /api/db-check`                                                                                               |
| Session and accounts        | `GET /api/v1/auth/session`, `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`                  |
| Catalogue                   | `GET /api/v1/cinemas`, `GET /api/v1/genres`, `GET /api/v1/movies`, `GET /api/v1/screenings`                                      |
| Seats and holds             | `GET /api/v1/screenings/:screeningId/seats`, `POST /api/v1/holds`, `DELETE /api/v1/holds/:holdId`                                |
| Bookings                    | `POST /api/v1/bookings`, `GET /api/v1/bookings/:reference`, `GET /api/v1/me/bookings`                                            |
| Owner tools                 | `/api/v1/owner/overview`, `/api/v1/owner/screenings`, `/api/v1/owner/bookings`, `/api/v1/owner/cashiers`, `/api/v1/owner/movies` |
| TMDB                        | `GET /api/v1/owner/movies/tmdb/search`, `POST /api/v1/owner/movies/import`                                                       |
| Staff operations            | `/api/v1/cashier/screenings`, `/api/v1/staff/reservations`                                                                       |
| Stripe event delivery       | `POST /api/stripe/webhook`                                                                                                       |

## Local setup

Use Git, Node.js 24 with npm, and an empty PostgreSQL database with permission to enable `btree_gist`. The team used Node.js 24.20.0. Stripe sandbox credentials enable checkout, and a TMDB read access token enables owner imports.

Commands below use **PowerShell**. Start each terminal in the repository root unless a step specifies another folder.

### 1. Clone and install

```powershell
git clone https://github.com/ZF-25/rio-theatres.git
cd rio-theatres
npm --prefix backend ci
npm --prefix frontend ci
```

### 2. Configure local environments

For a fresh clone, create the two local files.

```powershell
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env.local
```

Keep existing local files if you already configured them. Store credentials outside Git. Every `VITE_*` value is visible in the browser.

Use the [backend template](backend/.env.example) as a reference when editing `backend/.env`.

| Variable                  | Local value or purpose                                                                              |
| ------------------------- | --------------------------------------------------------------------------------------------------- |
| `PORT`                    | `5000`                                                                                              |
| `FRONTEND_URL`            | `http://localhost:5173` for Vite. Stripe uses this origin for redirects.                            |
| `DATABASE_URL`            | PostgreSQL connection string for the development database, including the provider's SSL parameters  |
| `TMDB_READ_ACCESS_TOKEN`  | TMDB API read access token                                                                          |
| `STRIPE_SECRET_KEY`       | Sandbox secret key beginning with `sk_test_`                                                        |
| `STRIPE_WEBHOOK_SECRET`   | Signing secret for the local Stripe listener                                                        |
| `ALLOW_SIMULATED_PAYMENT` | `false` for Stripe Checkout                                                                         |
| `CSRF_SECRET`             | Random secret for CSRF protection                                                                   |
| `TICKET_SECRET`           | Separate random secret for QR ticket signing. Keep it stable so existing tickets remain verifiable. |
| `DEFAULT_TICKET_PRICE`    | `12.00` in EUR. The selected screening sets the checkout price.                                     |
| `TEST_DATABASE_URL`       | Disposable test database only. See [Testing](#testing).                                             |

Run this command twice to generate independent values for the two application secrets.

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

The [frontend template](frontend/.env.example) contains the full API configuration. Use these values for integrated development and the hosted frontend build.

```dotenv
VITE_API_BASE_URL=/api/v1
VITE_DATA_MODE=api
VITE_AUTH_MODE=api
VITE_STAFF_MODE=api
VITE_BOOKING_MODE=api
VITE_API_OWNER_OVERVIEW=true
VITE_API_OWNER_SCREENINGS=true
VITE_API_OWNER_BOOKINGS=true
VITE_API_STAFF_RESERVATIONS=true
VITE_API_CUSTOMER_BOOKING=true
```

### 3. Initialize the database

For a **fresh development database**, run every SQL file in [migrations](database/migrations/) in ascending filename order from `001` through `012`. Then run the four [seed files](database/seeds/) from `001` through `004`. Use the Neon SQL Editor or a PostgreSQL client. Stop and resolve any SQL error before continuing.

The 12 migrations define 19 tables and 8 PostgreSQL enum types. The first migration enables `btree_gist` to prevent overlapping screenings in a room. The seeds create the Oulu and Tampere cinemas, rooms, seats, films and screenings. Seed `003` uses fixed dates. Seed `004` fills available slots over 14 Helsinki calendar days, including today. You can rerun it on a development database when the sample schedule expires. For an existing installation, apply only outstanding migrations and manage new showtimes through the Owner dashboard.

Create the initial owner on your development database. Enter a first name, last name, email and password when prompted.

```powershell
node backend/scripts/createAdmin.js
```

The database stores the Owner role as `admin`. Sign in through **Staff login** to create and assign cashiers. Customers register through the public registration page.

### 4. Start the application

| Terminal    | Command                         | Address                                        |
| ----------- | ------------------------------- | ---------------------------------------------- |
| 1 — Express | `npm --prefix backend run dev`  | [Backend health](http://localhost:5000/health) |
| 2 — Vite    | `npm --prefix frontend run dev` | [Local website](http://localhost:5173/)        |

Check [database connectivity](http://localhost:5000/api/db-check) for a `dbTime` response. A successful health check alone verifies that Express is running.

### 5. Test Stripe locally

With the Stripe CLI signed into the same sandbox as the backend, open a third terminal.

```powershell
stripe listen --forward-to localhost:5000/api/stripe/webhook
```

Copy the listener's signing secret into the local `STRIPE_WEBHOOK_SECRET`, restart Express and keep the listener running. Complete a new booking with [Stripe test payment details](https://docs.stripe.com/testing). Check both the webhook delivery and the confirmed QR ticket. The fallback can confirm a booking even if delivery fails.

## Testing

The repository contains **96 automated test cases**. The two Cypress projects use different backends and test data.

| Suite            | Count | Coverage                                                                                                                      |
| ---------------- | ----: | ----------------------------------------------------------------------------------------------------------------------------- |
| Backend          |    86 | 10 pricing and QR unit tests, 31 API and concurrency tests, 24 owner and cashier management tests, 21 staff reservation tests |
| Frontend Cypress |     4 | Login navigation, session persistence and logout, QR PNG download, duplicate TMDB import                                      |
| Isolated Cypress |     6 | Catalogue and screening data, guest checkout with simulated Stripe, seat conflicts and the HTTP 409 message                   |

### Release checks

The team ran the four frontend Cypress tests against the combined Express build and all four passed. The isolated suite passed all six cases using a disposable database and fake Stripe responses. The Owner and Staff suites passed 45 of 45 tests.

The team also completed a separate hosted Stripe sandbox checkout. Stripe Workbench recorded HTTP 200 for `checkout.session.completed` and the backend returned `{"received":true,"result":"confirmed"}`. This verifies the hosted webhook independently of the return-page fallback.

### Quick checks

```powershell
npm --prefix frontend run lint
npm --prefix frontend run build
npm --prefix backend run test:unit
```

### Backend integration tests

**The test reset drops and recreates the entire public schema.** Set `TEST_DATABASE_URL` in `backend/.env` to a separate disposable database such as `rio_test`. The database name must contain `test`. Keep `DATABASE_URL` configured for the separate development database. Never point the reset at a shared or deployed database.

```powershell
npm --prefix backend test
```

This command resets the test schema, applies migrations and seeds, and runs the suite serially. See the [backend test guide](backend/tests/README.md) for individual commands and fixtures.

### Frontend Cypress with the normal backend

Start Express and Vite as described above. Use dedicated local test accounts. The ticket test needs a confirmed booking visible in that customer's **My bookings**. The Owner test expects **Inception** (TMDB ID `27205`) to be present in the local catalogue. Import it once before running the suite.

Create the ignored file `frontend/cypress.env.json` and replace the example values locally.

```json
{
  "TEST_CUSTOMER_EMAIL": "customer@example.test",
  "TEST_CUSTOMER_PASSWORD": "<customer test password>",
  "TEST_BOOKING_REFERENCE": "<confirmed booking reference>",
  "TEST_OWNER_EMAIL": "owner@example.test",
  "TEST_OWNER_PASSWORD": "<owner test password>"
}
```

```powershell
cd frontend
npx cypress run --browser chrome
```

For the combined Express build, use `npx cypress run --browser chrome --config baseUrl=http://localhost:5000` from the same directory.

### Isolated Cypress with a test backend

Stop the normal backend first. Both servers use port 5000. Configure the disposable database described above, then install the separate Cypress project with `npm --prefix e2e ci`.

| Terminal | Command from repository root          |
| -------- | ------------------------------------- |
| 1        | `npm --prefix backend run e2e:server` |
| 2        | `npm --prefix frontend run dev`       |
| 3        | `npm --prefix e2e run cy:run`         |

The first command resets the test database and starts a backend with test-only helpers and fake Stripe responses. Run the suites separately to prevent competing resets. Use `npm --prefix e2e run cy:open` for the interactive runner. See the [isolated Cypress guide](e2e/README.md).

## Deployment

The [hosted application](https://rio-theaters.onrender.com/) runs on a single Render Web Service backed by Neon PostgreSQL. The release branch is `main`. The team uses `testing-branch` for integration before merging a release.

### Preview the combined build locally

Stop the development servers. For this preview, set `FRONTEND_URL` to the Express origin so Stripe redirects back to port 5000.

```powershell
npm --prefix frontend run build
$env:SERVE_FRONTEND = "true"
$env:FRONTEND_URL = "http://localhost:5000"
npm --prefix backend start
```

Open [the combined application](http://localhost:5000/) and refresh [the login page](http://localhost:5000/login) directly. After stopping the server, close this terminal to clear the preview overrides.

### Render configuration

Use the following settings for a release deployment. The same service can track `testing-branch` for staging. Verify the branch and commit on the Render dashboard after switching to `main`.

| Setting        | Value                                                                                                             |
| -------------- | ----------------------------------------------------------------------------------------------------------------- |
| Service        | Node Web Service, Frankfurt                                                                                       |
| Repository     | `ZF-25/rio-theatres`                                                                                              |
| Release branch | `main`                                                                                                            |
| Root directory | Repository root (leave the field empty)                                                                           |
| Build command  | `npm --prefix backend ci --omit=dev && npm --prefix frontend ci --include=dev && npm --prefix frontend run build` |
| Start command  | `npm --prefix backend start`                                                                                      |
| Health check   | `/health`                                                                                                         |

Set the frontend variables above before building. Configure the backend credentials in Render, use the intended Neon database and provide independent hosted CSRF and ticket secrets. Render supplies `PORT`. Keep `TEST_DATABASE_URL` and the isolated test server out of the hosted service.

```dotenv
NODE_ENV=production
NODE_VERSION=24.20.0
CYPRESS_INSTALL_BINARY=0
FRONTEND_URL=https://rio-theaters.onrender.com
ALLOW_SIMULATED_PAYMENT=false
DEFAULT_TICKET_PRICE=12.00
```

For a separate deployment, replace the frontend origin with the service's assigned HTTPS URL. Express serves the built frontend when `NODE_ENV=production`.

### Hosted Stripe webhook

Register the following endpoint in the Stripe sandbox used by the hosted secret key.

```text
https://rio-theaters.onrender.com/api/stripe/webhook
```

Subscribe to these events in snapshot format.

- `checkout.session.completed`
- `checkout.session.expired`
- `checkout.session.async_payment_succeeded`
- `checkout.session.async_payment_failed`

Set Render's `STRIPE_WEBHOOK_SECRET` to the signing secret for that specific hosted endpoint and redeploy. The local CLI listener has a different secret.

### Release verification

1. Check that the Render deploy matches the intended Git commit. Verify `/health` and `/api/db-check`.
2. Load the programme for both cinemas, open a screening and refresh a nested route.
3. Complete a sandbox booking. Verify the matching event received HTTP 200 in Stripe Workbench and check the response body. A result of `confirmed` shows the webhook confirmed that booking.
4. Open the QR ticket in **My bookings**, download the PNG and verify logout.
5. Check staff access, cashier theatre assignment and Owner movie management.

## Troubleshooting

| Symptom                                        | What to check                                                                                                                              |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Express returns JSON 404 at `/`                | Build the frontend first and enable `SERVE_FRONTEND=true` in the same terminal that starts Express.                                        |
| Hosted site shows demo content                 | Check the four Vite mode variables and feature flags, then rebuild the frontend.                                                           |
| Movies appear without upcoming shows           | Check the cinema, screening status, dates and the upcoming screening seed on a fresh database.                                             |
| Payment succeeds but the booking stays pending | Inspect Stripe event deliveries, the endpoint signing secret and backend logs. Verify that the key and webhook belong to the same sandbox. |
| Cypress reports missing credentials            | Check the five keys in `frontend/cypress.env.json` and the selected customer’s confirmed booking.                                          |
| Test server cannot bind to port 5000           | Stop the normal Express process before starting the isolated suite.                                                                        |

## Team

| Contributor       | Main responsibilities                                                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Zainab Fatima     | React frontend, responsive design, API integration, frontend Cypress tests, Express static hosting and Render deployment                          |
| Ruvindra Nimshani | Customer APIs, seat holds and concurrency, checkout, Stripe payments and webhooks, QR signing, backend and isolated Cypress tests                 |
| Maryna (Marina)   | PostgreSQL design and migrations, Neon setup, authentication and authorization, Owner and Cashier APIs, TMDB integration and staff workflow tests |

The team tracked tasks in GitHub Issues and Projects, integrated feature branches into `testing-branch` and used merge commits to preserve individual contributions. The team merged the integrated application into `main` through [PR #116](https://github.com/ZF-25/rio-theatres/pull/116).

## Scope and future improvements

The hosted demo uses sandbox payments. Guests rely on their original session to revisit a booking. Future improvements include email ticket delivery, guest booking recovery and automated release checks in GitHub Actions.

## Acknowledgements

Movie metadata and posters are sourced through [TMDB](https://www.themoviedb.org/). This product uses the TMDB API but is not endorsed or certified by TMDB. Payments use [Stripe](https://stripe.com/) in sandbox mode.
