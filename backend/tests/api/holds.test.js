// Seat holds and price quotes through the real API (issue #63).
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { pool, startServer, browser, upcomingScreening, freeSeats, seatStatus } = require('../helpers/app');
const { eurosToCents, childPriceCents } = require('../../src/services/pricing');

describe('seat holds and quotes', () => {
  let server, ann, bob, screening;

  before(async () => {
    server = await startServer();
    ann = await browser(server.base).start();
    bob = await browser(server.base).start();
    screening = await upcomingScreening(0);
  });
  after(() => server.close());

  const holdBody = (seatIds, adult, child) => ({ screeningId: screening.id, seatIds, tickets: { adult, child } });

  it('creates a 15-minute hold with a backend-calculated quote', async () => {
    const seats = await freeSeats(server.base, screening.id, 2);
    const r = await ann.post('/holds', holdBody(seats, 1, 1));
    assert.equal(r.status, 201, JSON.stringify(r.body));

    const adult = eurosToCents(screening.price);
    const child = childPriceCents(adult);
    const { quote, expiresAt, status, seatIds } = r.body.data;
    assert.equal(status, 'active');
    assert.deepEqual(seatIds, seats);
    assert.equal(quote.adultUnitPriceCents, adult);
    assert.equal(quote.childUnitPriceCents, child);
    assert.equal(quote.totalCents, adult + child);

    const minutes = (new Date(expiresAt) - Date.now()) / 60000;
    assert.ok(minutes > 14 && minutes <= 15, `hold lasts ${minutes.toFixed(1)} min`);

    for (const seat of seats) assert.equal(await seatStatus(server.base, screening.id, seat), 'held');
  });

  it('never accepts a price from the browser', async () => {
    const seats = await freeSeats(server.base, screening.id, 1);
    const r = await ann.post('/holds', { ...holdBody(seats, 1, 0), totalCents: 1 });
    assert.equal(r.status, 422);
    assert.equal(r.body.error.code, 'VALIDATION_ERROR');
  });

  it('requires as many tickets as seats', async () => {
    const seats = await freeSeats(server.base, screening.id, 2);
    const r = await ann.post('/holds', holdBody(seats, 1, 0));
    assert.equal(r.status, 422);
    assert.ok(r.body.error.fieldErrors.tickets);
  });

  it('accepts only adult and child ticket types', async () => {
    const seats = await freeSeats(server.base, screening.id, 1);
    const r = await ann.post('/holds', { screeningId: screening.id, seatIds: seats, tickets: { adult: 0, child: 0, senior: 1 } });
    assert.equal(r.status, 422);
  });

  it('rejects a hold without the CSRF token', async () => {
    const seats = await freeSeats(server.base, screening.id, 1);
    const r = await ann.post('/holds', holdBody(seats, 1, 0), { csrf: false });
    assert.equal(r.status, 403);
    assert.equal(r.body.error.code, 'CSRF_INVALID');
  });

  it('gives 409 SEATS_UNAVAILABLE when another customer holds the seat', async () => {
    const [seat] = await freeSeats(server.base, screening.id, 1);
    assert.equal((await ann.post('/holds', holdBody([seat], 1, 0))).status, 201);
    const r = await bob.post('/holds', holdBody([seat], 1, 0));
    assert.equal(r.status, 409);
    assert.equal(r.body.error.code, 'SEATS_UNAVAILABLE');
    assert.deepEqual(r.body.error.details.unavailableSeatIds, [seat]);
  });

  it('returns the same hold when a request is retried with the same Idempotency-Key', async () => {
    const seats = await freeSeats(server.base, screening.id, 1);
    const key = crypto.randomUUID();
    const first = await ann.post('/holds', holdBody(seats, 1, 0), { idempotencyKey: key });
    const retry = await ann.post('/holds', holdBody(seats, 1, 0), { idempotencyKey: key });
    assert.equal(first.status, 201);
    assert.equal(retry.status, 201);
    assert.equal(retry.body.data.id, first.body.data.id);
    const { rows } = await pool.query(
      "SELECT count(*)::int AS n FROM seat_holds WHERE screening_id = $1 AND seat_id = $2 AND hold_status = 'active'",
      [Number(screening.id), Number(seats[0])]
    );
    assert.equal(rows[0].n, 1);
  });

  it("does not show one customer's hold to another (404)", async () => {
    const seats = await freeSeats(server.base, screening.id, 1);
    const hold = await ann.post('/holds', holdBody(seats, 1, 0));
    assert.equal((await ann.get(`/holds/${hold.body.data.id}`)).status, 200);
    assert.equal((await bob.get(`/holds/${hold.body.data.id}`)).status, 404);
  });

  it('frees the seats when the customer releases the hold', async () => {
    const [seat] = await freeSeats(server.base, screening.id, 1);
    const hold = await ann.post('/holds', holdBody([seat], 1, 0));
    const r = await ann.del(`/holds/${hold.body.data.id}`);
    assert.equal(r.status, 204);
    assert.equal(await seatStatus(server.base, screening.id, seat), 'available');
  });

  it('frees the seats automatically when the hold expires (410 afterwards)', async () => {
    const [seat] = await freeSeats(server.base, screening.id, 1);
    const hold = await ann.post('/holds', holdBody([seat], 1, 0));
    // Pretend the hold was made 16 minutes ago.
    await pool.query(
      "UPDATE checkout_holds SET created_at = NOW() - INTERVAL '16 minutes', expires_at = NOW() - INTERVAL '1 minute' WHERE checkout_hold_id = $1",
      [Number(hold.body.data.id)]
    );
    await pool.query(
      "UPDATE seat_holds SET created_at = NOW() - INTERVAL '16 minutes', expires_at = NOW() - INTERVAL '1 minute' WHERE checkout_hold_id = $1",
      [Number(hold.body.data.id)]
    );
    assert.equal(await seatStatus(server.base, screening.id, seat), 'available');
    const r = await ann.get(`/holds/${hold.body.data.id}`);
    assert.equal(r.status, 410);
    assert.equal(r.body.error.code, 'HOLD_EXPIRED');
    assert.equal((await bob.post('/holds', holdBody([seat], 1, 0))).status, 201);
  });
});
