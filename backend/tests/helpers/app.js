// Starts the real Express app (in this process, on a free port) against the
// test database, with Stripe faked. Gives tests a small "browser" that keeps
// the rio_session cookie and CSRF token, exactly like the React frontend.
require('./env');
const stripeFake = require('./stripe-mock');

const crypto = require('crypto');
const bcrypt = require('bcrypt');
const Stripe = require('stripe');
const app = require('../../app');
const pool = require('../../src/config/db');

const realStripe = new Stripe('sk_test_mock');

async function startServer() {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      await pool.end();
    },
  };
}

// One customer's browser: keeps the session cookie and CSRF token.
function browser(base) {
  const b = { cookie: null, csrf: null };

  b.request = async (method, path, body, { csrf = true, idempotencyKey } = {}) => {
    const headers = { 'content-type': 'application/json' };
    if (b.cookie) headers.cookie = b.cookie;
    if (csrf && b.csrf && method !== 'GET') headers['x-csrf-token'] = b.csrf;
    if (method === 'POST' && (path.startsWith('/holds') || path.startsWith('/bookings'))) {
      headers['idempotency-key'] = idempotencyKey || crypto.randomUUID();
    }
    const res = await fetch(`${base}/api/v1${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie && setCookie.includes('rio_session=')) b.cookie = setCookie.split(';')[0];
    const text = await res.text();
    const json = text ? JSON.parse(text) : null;
    if (json?.data?.csrfToken) b.csrf = json.data.csrfToken;
    return { status: res.status, body: json };
  };
b.get = (path) => b.request('GET', path);
b.post = (path, body, opts) => b.request('POST', path, body, opts);
b.put = (path, body, opts) => b.request('PUT', path, body, opts);
b.patch = (path, body, opts) => b.request('PATCH', path, body, opts);
b.del = (path, opts) => b.request('DELETE', path, undefined, opts);

  // Start a guest session (what the frontend does on first load).
  b.start = async () => {
    const r = await b.get('/auth/session');
    if (r.status !== 200 || !b.csrf) throw new Error(`GET /auth/session failed: ${r.status}`);
    return b;
  };
  b.login = async (user) => {
    const r = await b.post('/auth/login', { email: user.email, password: user.password });
    if (r.status !== 200) throw new Error(`login failed: ${r.status} ${JSON.stringify(r.body)}`);
    return r;
  };
  return b;
}

// Creates a user directly in the test database (no registration rate limit).
async function makeUser(role = 'customer') {
  const id = crypto.randomUUID().slice(0, 8);
  const user = { email: `${role}.${id}@test.example`, password: `Pass-${id}-word`, firstName: 'Test', lastName: role };
  const hash = await bcrypt.hash(user.password, 4);
  const { rows } = await pool.query(
    `INSERT INTO users (first_name, last_name, email, password_hash, role, active)
     VALUES ($1, $2, $3, $4, $5, true) RETURNING user_id`,
    [user.firstName, user.lastName, user.email, hash, role]
  );
  return { ...user, id: rows[0].user_id };
}

// The n-th upcoming screening (more than a day ahead). Each test file uses
// different numbers, so files never compete for the same seats.
async function upcomingScreening(n) {
  const { rows } = await pool.query(
    `SELECT screening_id::text AS id, ticket_price::text AS price
       FROM screenings
      WHERE start_time > NOW() + INTERVAL '1 day' AND status = 'scheduled'
      ORDER BY start_time, screening_id
      OFFSET $1 LIMIT 1`,
    [n]
  );
  if (!rows.length) throw new Error(`No upcoming screening #${n}: run npm test (it reseeds the test database).`);
  return rows[0];
}

// Seat IDs that the public seat map shows as available.
async function freeSeats(base, screeningId, count) {
  const res = await fetch(`${base}/api/v1/screenings/${screeningId}/seats`);
  const { data } = await res.json();
  const free = data.seats.filter((s) => s.status === 'available').map((s) => s.id);
  if (free.length < count) throw new Error(`Only ${free.length} free seats in screening ${screeningId}`);
  return free.slice(0, count);
}

async function seatStatus(base, screeningId, seatId) {
  const res = await fetch(`${base}/api/v1/screenings/${screeningId}/seats`);
  const { data } = await res.json();
  return data.seats.find((s) => s.id === seatId)?.status;
}

// Sends a correctly signed Stripe webhook (or a wrongly signed one).
async function sendWebhook(base, type, session, { id = `evt_${crypto.randomUUID().replace(/-/g, '')}`, secret = process.env.STRIPE_WEBHOOK_SECRET } = {}) {
  const payload = JSON.stringify({ id, object: 'event', type, data: { object: session } });
  const signature = realStripe.webhooks.generateTestHeaderString({ payload, secret });
  const res = await fetch(`${base}/api/stripe/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'stripe-signature': signature },
    body: payload,
  });
  return { status: res.status, body: await res.json(), id };
}

async function stripeSessionIdOf(reference) {
  const { rows } = await pool.query('SELECT stripe_session_id FROM bookings WHERE reference = $1', [reference]);
  return rows[0]?.stripe_session_id;
}

module.exports = {
  pool,
  stripeFake,
  startServer,
  browser,
  makeUser,
  upcomingScreening,
  freeSeats,
  seatStatus,
  sendWebhook,
  stripeSessionIdOf,
};
