// Guest checkout, and keeping a guest's hold when they sign in (issue #63).
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { pool, stripeFake, startServer, browser, makeUser, upcomingScreening, freeSeats, sendWebhook, stripeSessionIdOf } = require('../helpers/app');

describe('guest checkout and sign-in', () => {
  let server, screening;

  before(async () => {
    server = await startServer();
    screening = await upcomingScreening(5);
  });
  after(() => server.close());

  async function guestHold(guest, count = 1) {
    const seats = await freeSeats(server.base, screening.id, count);
    const r = await guest.post('/holds', { screeningId: screening.id, seatIds: seats, tickets: { adult: count, child: 0 } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body.data;
  }

  it('a guest can buy without an account', async () => {
    const guest = await browser(server.base).start();
    const hold = await guestHold(guest);
    const r = await guest.post('/bookings', { holdId: hold.id, customer: { name: 'Guest Person', email: 'guest@test.example' }, paymentMethod: 'stripe' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.data.isGuest, true);

    const { rows } = await pool.query('SELECT user_id, guest_name, guest_email FROM bookings WHERE reference = $1', [r.body.data.reference]);
    assert.equal(rows[0].user_id, null);
    assert.equal(rows[0].guest_name, 'Guest Person');
    assert.equal(rows[0].guest_email, 'guest@test.example');

    await sendWebhook(server.base, 'checkout.session.completed', stripeFake.markPaid(await stripeSessionIdOf(r.body.data.reference)));
    const b = await guest.get(`/bookings/${r.body.data.reference}`);
    assert.equal(b.body.data.bookingStatus, 'confirmed');
    assert.ok(b.body.data.ticket?.code, 'guest gets a QR ticket too');

    const other = await browser(server.base).start();
    assert.equal((await other.get(`/bookings/${r.body.data.reference}`)).status, 404);
  });

  it('booking history needs an account (guest gets 401)', async () => {
    const guest = await browser(server.base).start();
    assert.equal((await guest.get('/me/bookings')).status, 401);
  });

  it('signing in keeps the same hold: seats, price and timer unchanged', async () => {
    const user = await makeUser('customer');
    const guest = await browser(server.base).start();
    const before = await guestHold(guest, 2);
    await guest.login(user);
    const after = await guest.get(`/holds/${before.id}`);
    assert.equal(after.status, 200);
    assert.equal(after.body.data.id, before.id);
    assert.deepEqual(after.body.data.seatIds, before.seatIds);
    assert.equal(after.body.data.expiresAt, before.expiresAt);
    assert.equal(after.body.data.quote.totalCents, before.quote.totalCents);

    const r = await guest.post('/bookings', { holdId: before.id, customer: { name: 'Signed In', email: user.email }, paymentMethod: 'stripe' });
    assert.equal(r.status, 201);
    assert.equal(r.body.data.isGuest, false);
  });

  it('signing in still works when the guest has an old expired hold', async () => {
    const user = await makeUser('customer');
    const guest = await browser(server.base).start();
    const old = await guestHold(guest);
    await pool.query(
      "UPDATE checkout_holds SET created_at = NOW() - INTERVAL '20 minutes', expires_at = NOW() - INTERVAL '5 minutes' WHERE checkout_hold_id = $1",
      [Number(old.id)]
    );
    const r = await guest.post('/auth/login', { email: user.email, password: user.password });
    assert.equal(r.status, 200, JSON.stringify(r.body));
  });

  it('registering still works when the guest has an old expired hold', async () => {
    const guest = await browser(server.base).start();
    const old = await guestHold(guest);
    await pool.query(
      "UPDATE checkout_holds SET created_at = NOW() - INTERVAL '20 minutes', expires_at = NOW() - INTERVAL '5 minutes' WHERE checkout_hold_id = $1",
      [Number(old.id)]
    );
    const id = crypto.randomUUID().slice(0, 8);
    const r = await guest.post('/auth/register', {
      firstName: 'New', lastName: 'Customer', email: `new.${id}@test.example`, password: `Pass-${id}-word`,
    });
    assert.ok([200, 201].includes(r.status), JSON.stringify(r.body));
  });
});
