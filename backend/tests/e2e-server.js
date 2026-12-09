// Backend for the Cypress end-to-end tests (e2e/ folder).
//
// Runs the REAL backend on port 5000 (where the Vite dev server sends /api),
// but against the TEST database (TEST_DATABASE_URL) and with Stripe faked.
// It also adds a few test-only helpers under /__e2e, because a browser test
// cannot fill in Stripe's real payment page. Never deploy this file.
//
// Start it with:  npm run e2e:server   (stop your normal `npm run dev` first)
require('./helpers/env');
const stripeFake = require('./helpers/stripe-mock');
const crypto = require('crypto');
const express = require('express');
const Stripe = require('stripe');
const app = require('../app');
const pool = require('../src/config/db');

const PORT = Number(process.env.E2E_PORT || 5000);
const realStripe = new Stripe('sk_test_mock');
const helpers = express.Router();
helpers.use(express.json());

// An upcoming screening with plenty of free seats (and its movie).
helpers.get('/screening', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT s.screening_id::text AS id, s.movie_id::text AS "movieId"
         FROM screenings s
        WHERE s.start_time > NOW() + INTERVAL '1 day' AND s.status = 'scheduled'
          AND NOT EXISTS (SELECT 1 FROM booking_seats bs WHERE bs.screening_id = s.screening_id)
        ORDER BY s.start_time, s.screening_id
        OFFSET $1 LIMIT 1`,
      [Number(req.query.n || 0)]
    );
    if (!rows.length) return res.status(404).json({ error: 'No free upcoming screening: run npm run test:db' });
    return res.json(rows[0]);
  } catch (err) {
    return next(err);
  }
});

// "Another customer" holds one seat, through the real API.
helpers.post('/hold-seat', async (req, res, next) => {
  try {
    const base = `http://127.0.0.1:${PORT}/api/v1`;
    const session = await fetch(`${base}/auth/session`);
    const cookie = session.headers.get('set-cookie').split(';')[0];
    const { data } = await session.json();
    const hold = await fetch(`${base}/holds`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie, 'x-csrf-token': data.csrfToken, 'idempotency-key': crypto.randomUUID() },
      body: JSON.stringify({ screeningId: String(req.body.screeningId), seatIds: [String(req.body.seatId)], tickets: { adult: 1, child: 0 } }),
    });
    return res.status(hold.status).json(await hold.json());
  } catch (err) {
    return next(err);
  }
});

// Simulate the customer paying on Stripe's page: Stripe marks the session
// paid and sends the signed checkout.session.completed webhook.
helpers.post('/pay/:reference', async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT stripe_session_id FROM bookings WHERE reference = $1', [req.params.reference]);
    const sessionId = rows[0]?.stripe_session_id;
    if (!sessionId || !stripeFake.sessions.has(sessionId)) return res.status(404).json({ error: 'No Stripe checkout for this booking' });
    const session = stripeFake.markPaid(sessionId);
    const payload = JSON.stringify({ id: `evt_e2e_${crypto.randomUUID().replace(/-/g, '')}`, object: 'event', type: 'checkout.session.completed', data: { object: session } });
    const webhook = await fetch(`http://127.0.0.1:${PORT}/api/stripe/webhook`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': realStripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET }),
      },
      body: payload,
    });
    return res.status(webhook.status).json(await webhook.json());
  } catch (err) {
    return next(err);
  }
});

const server = express();
server.use('/__e2e', helpers);
server.use(app);
server.listen(PORT, () => {
  console.log(`E2E test backend on http://localhost:${PORT} (test database, fake Stripe). Ctrl+C to stop.`);
});
