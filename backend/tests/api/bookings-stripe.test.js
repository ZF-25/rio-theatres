// Booking creation, Stripe checkout, webhooks, QR ticket and reconciliation
// (issue #63). Stripe itself is faked; webhook signatures are real.
const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const {
  pool, stripeFake, startServer, browser, makeUser, upcomingScreening,
  freeSeats, seatStatus, sendWebhook, stripeSessionIdOf,
} = require('../helpers/app');

describe('bookings and Stripe payments', () => {
  let server, ann, screening;

  before(async () => {
    server = await startServer();
    ann = await browser(server.base).start();
    await ann.login(await makeUser('customer'));
    screening = await upcomingScreening(3);
  });
  beforeEach(() => stripeFake.reset());
  after(() => server.close());

  async function checkout(who = ann, seatCount = 1, email = 'ann@test.example') {
    const seats = await freeSeats(server.base, screening.id, seatCount);
    const hold = await who.post('/holds', { screeningId: screening.id, seatIds: seats, tickets: { adult: seatCount, child: 0 } });
    assert.equal(hold.status, 201, JSON.stringify(hold.body));
    const booking = await who.post('/bookings', { holdId: hold.body.data.id, customer: { name: 'Ann Test', email }, paymentMethod: 'stripe' });
    return { seats, hold: hold.body.data, booking, reference: booking.body.data?.reference };
  }
  const read = (reference, who = ann) => who.get(`/bookings/${reference}`);

  it('starts a Stripe checkout: pending, payment link, no ticket yet', async () => {
    const { booking, seats } = await checkout();
    assert.equal(booking.status, 201, JSON.stringify(booking.body));
    const b = booking.body.data;
    assert.equal(b.bookingStatus, 'pending');
    assert.equal(b.paymentStatus, 'pending');
    assert.match(b.checkoutUrl, /^https:\/\/checkout\.stripe\.com\//);
    assert.equal(b.ticket, null);
    const minutes = (new Date(b.paymentExpiresAt) - Date.now()) / 60000;
    assert.ok(minutes > 29 && minutes <= 31, `checkout lasts ${minutes.toFixed(1)} min (Stripe minimum 30)`);
    assert.equal(await seatStatus(server.base, screening.id, seats[0]), 'held');
  });

  it('rejects payment methods other than Stripe', async () => {
    const seats = await freeSeats(server.base, screening.id, 1);
    const hold = await ann.post('/holds', { screeningId: screening.id, seatIds: seats, tickets: { adult: 1, child: 0 } });
    for (const paymentMethod of ['card', 'simulated']) {
      const r = await ann.post('/bookings', { holdId: hold.body.data.id, customer: { name: 'A', email: 'a@test.example' }, paymentMethod });
      assert.equal(r.status, 422, `${paymentMethod}: ${JSON.stringify(r.body)}`);
    }
  });

  it('ignores webhooks with a wrong signature', async () => {
    const { reference } = await checkout();
    const session = stripeFake.markPaid(await stripeSessionIdOf(reference));
    stripeFake.failRetrieve = true; // so reading the booking cannot reconcile it either
    const r = await sendWebhook(server.base, 'checkout.session.completed', session, { secret: 'whsec_wrong' });
    assert.equal(r.status, 400);
    assert.equal((await read(reference)).body.data.bookingStatus, 'pending');
  });

  it('a verified "paid" webhook confirms the booking and creates the QR ticket', async () => {
    const { reference, seats } = await checkout();
    const session = stripeFake.markPaid(await stripeSessionIdOf(reference));
    const r = await sendWebhook(server.base, 'checkout.session.completed', session);
    assert.equal(r.status, 200);
    assert.equal(r.body.result, 'confirmed');

    const b = (await read(reference)).body.data;
    assert.equal(b.bookingStatus, 'confirmed');
    assert.equal(b.paymentStatus, 'paid');
    assert.equal(b.checkoutUrl, null);
    assert.match(b.ticket.code, new RegExp(`^RIO1\\.${reference}\\.`));
    assert.equal(await seatStatus(server.base, screening.id, seats[0]), 'booked');

    const mine = await ann.get('/me/bookings');
    assert.ok(mine.body.data.some((x) => x.reference === reference && x.bookingStatus === 'confirmed'));

    const again = await sendWebhook(server.base, 'checkout.session.completed', session, { id: r.id });
    assert.equal(again.body.result, 'duplicate', 'the same event is processed only once');
  });

  it('an expired checkout releases the seats and gets no ticket', async () => {
    const { reference, seats } = await checkout();
    const session = stripeFake.markExpired(await stripeSessionIdOf(reference));
    const r = await sendWebhook(server.base, 'checkout.session.expired', session);
    assert.equal(r.body.result, 'expired');
    const b = (await read(reference)).body.data;
    assert.equal(b.bookingStatus, 'expired');
    assert.equal(b.paymentStatus, 'failed');
    assert.equal(b.ticket, null);
    assert.equal(await seatStatus(server.base, screening.id, seats[0]), 'available');
    assert.ok(!(await ann.get('/me/bookings')).body.data.some((x) => x.reference === reference), 'hidden from My bookings');
  });

  it('a payment that arrives after expiry is refunded, never double-sold', async () => {
    const { reference } = await checkout();
    const sessionId = await stripeSessionIdOf(reference);
    await sendWebhook(server.base, 'checkout.session.expired', stripeFake.markExpired(sessionId));
    const r = await sendWebhook(server.base, 'checkout.session.completed', stripeFake.markPaid(sessionId));
    assert.equal(r.body.result, 'refunded');
    assert.ok(stripeFake.calls.some(([m]) => m === 'refunds.create'));
    const b = (await read(reference)).body.data;
    assert.equal(b.bookingStatus, 'cancelled');
    assert.equal(b.paymentStatus, 'refunded');
  });

  it('a missed webhook is repaired when the booking is opened (reconcile)', async () => {
    const { reference } = await checkout();
    stripeFake.markPaid(await stripeSessionIdOf(reference)); // paid on Stripe, no webhook sent
    const b = (await read(reference)).body.data;
    assert.equal(b.bookingStatus, 'confirmed');
    assert.ok(b.ticket?.code);
    assert.ok(stripeFake.calls.some(([m]) => m === 'sessions.retrieve'));
  });

  it('an unpaid open checkout stays pending when opened', async () => {
    const { reference } = await checkout();
    const b = (await read(reference)).body.data;
    assert.equal(b.bookingStatus, 'pending');
    assert.ok(b.checkoutUrl);
  });

  it('if Stripe is down, nothing is saved and the hold can be retried', async () => {
    const seats = await freeSeats(server.base, screening.id, 1);
    const hold = await ann.post('/holds', { screeningId: screening.id, seatIds: seats, tickets: { adult: 1, child: 0 } });
    stripeFake.failNextCreate = true;
    const body = { holdId: hold.body.data.id, customer: { name: 'A', email: 'a@test.example' }, paymentMethod: 'stripe' };
    const failed = await ann.post('/bookings', body);
    assert.equal(failed.status, 502);
    assert.equal(failed.body.error.code, 'PAYMENT_PROVIDER_ERROR');
    assert.equal((await ann.get(`/holds/${hold.body.data.id}`)).body.data.status, 'active');
    assert.equal((await ann.post('/bookings', body)).status, 201);
  });

  it("another customer cannot read someone's booking (404)", async () => {
    const { reference } = await checkout();
    const bob = await browser(server.base).start();
    assert.equal((await read(reference, bob)).status, 404);
  });

  it('a booking for a cancelled screening shows no ticket', async () => {
    const { reference } = await checkout();
    await sendWebhook(server.base, 'checkout.session.completed', stripeFake.markPaid(await stripeSessionIdOf(reference)));
    await pool.query("UPDATE screenings SET status = 'cancelled' WHERE screening_id = $1", [Number(screening.id)]);
    try {
      const b = (await read(reference)).body.data;
      assert.equal(b.screening.status, 'cancelled');
      assert.equal(b.ticket, null);
    } finally {
      await pool.query("UPDATE screenings SET status = 'scheduled' WHERE screening_id = $1", [Number(screening.id)]);
    }
  });
});
