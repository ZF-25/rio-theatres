// Many customers clicking at the same moment can never get the same seat
// (issue #64: concurrency test for double-booking).
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { pool, stripeFake, startServer, browser, upcomingScreening, freeSeats } = require('../helpers/app');

describe('concurrency: no double booking', () => {
  let server, screening;

  before(async () => {
    server = await startServer();
    screening = await upcomingScreening(1);
    stripeFake.reset();
  });
  after(() => server.close());

  const holdBody = (seatIds) => ({ screeningId: screening.id, seatIds, tickets: { adult: seatIds.length, child: 0 } });
  const customers = (n) => Promise.all(Array.from({ length: n }, () => browser(server.base).start()));

  it('10 customers hold the same seat at once: exactly one wins', async () => {
    const [seat] = await freeSeats(server.base, screening.id, 1);
    const people = await customers(10);
    const results = await Promise.all(people.map((p) => p.post('/holds', holdBody([seat]))));

    const statuses = results.map((r) => r.status).sort();
    assert.equal(statuses.filter((s) => s === 201).length, 1, `statuses: ${statuses}`);
    assert.equal(statuses.filter((s) => s === 409).length, 9, `statuses: ${statuses}`);
    for (const r of results.filter((x) => x.status === 409)) assert.equal(r.body.error.code, 'SEATS_UNAVAILABLE');

    const { rows } = await pool.query(
      "SELECT count(*)::int AS n FROM seat_holds WHERE screening_id = $1 AND seat_id = $2 AND hold_status = 'active'",
      [Number(screening.id), Number(seat)]
    );
    assert.equal(rows[0].n, 1, 'only one active hold row for the seat');
  });

  it('overlapping seat selections at once: only one hold gets the shared seat', async () => {
    const [a, shared, b] = await freeSeats(server.base, screening.id, 3);
    const [p1, p2] = await customers(2);
    const [r1, r2] = await Promise.all([p1.post('/holds', holdBody([a, shared])), p2.post('/holds', holdBody([shared, b]))]);
    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [201, 409]);
    const loser = r1.status === 409 ? r1 : r2;
    assert.deepEqual(loser.body.error.details.unavailableSeatIds, [shared]);
  });

  it('the same hold bought 5 times at once (different keys): one booking only', async () => {
    const [p] = await customers(1);
    const seats = await freeSeats(server.base, screening.id, 1);
    const hold = await p.post('/holds', holdBody(seats));
    const buy = () => p.post('/bookings', { holdId: hold.body.data.id, customer: { name: 'Race', email: 'race@test.example' }, paymentMethod: 'stripe' });
    const results = await Promise.all(Array.from({ length: 5 }, buy));

    const statuses = results.map((r) => r.status).sort();
    assert.equal(statuses.filter((s) => s === 201).length, 1, `statuses: ${statuses}`);
    for (const r of results.filter((x) => x.status !== 201)) assert.equal(r.body.error.code, 'HOLD_ALREADY_CONSUMED');

    const { rows } = await pool.query('SELECT count(*)::int AS n FROM bookings WHERE checkout_hold_id = $1', [Number(hold.body.data.id)]);
    assert.equal(rows[0].n, 1);
    assert.equal(stripeFake.calls.filter(([m]) => m === 'sessions.create').length, 1, 'only one Stripe checkout started');
  });

  it('a double-clicked purchase (same Idempotency-Key) returns one booking', async () => {
    const [p] = await customers(1);
    const seats = await freeSeats(server.base, screening.id, 1);
    const hold = await p.post('/holds', holdBody(seats));
    const key = crypto.randomUUID();
    const body = { holdId: hold.body.data.id, customer: { name: 'Double', email: 'double@test.example' }, paymentMethod: 'stripe' };
    const [r1, r2] = await Promise.all([p.post('/bookings', body, { idempotencyKey: key }), p.post('/bookings', body, { idempotencyKey: key })]);
    assert.equal(r1.status, 201);
    assert.equal(r2.status, 201);
    assert.equal(r1.body.data.reference, r2.body.data.reference);
  });

  it('a seat being paid for cannot be held by anyone else', async () => {
    const [p1, p2] = await customers(2);
    const [seat] = await freeSeats(server.base, screening.id, 1);
    const hold = await p1.post('/holds', holdBody([seat]));
    const booking = await p1.post('/bookings', { holdId: hold.body.data.id, customer: { name: 'Payer', email: 'payer@test.example' }, paymentMethod: 'stripe' });
    assert.equal(booking.body.data.bookingStatus, 'pending');
    const r = await p2.post('/holds', holdBody([seat]));
    assert.equal(r.status, 409);
  });
});
