// Ticket pricing rules (pricing.js). No database needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const { eurosToCents, childPriceCents, buildQuote } = require('../../src/services/pricing');

test('eurosToCents turns database prices into whole cents', () => {
  assert.equal(eurosToCents('12.00'), 1200);
  assert.equal(eurosToCents('12.99'), 1299);
  assert.equal(eurosToCents('12.5'), 1250);
  assert.equal(eurosToCents('12'), 1200);
  assert.equal(eurosToCents('0.10'), 10);
});

test('child price is half the adult price, rounding a half cent up', () => {
  assert.equal(childPriceCents(1200), 600);
  assert.equal(childPriceCents(1800), 900);
  assert.equal(childPriceCents(1299), 650); // 649.5 -> 650
  assert.equal(childPriceCents(1), 1);
  assert.equal(childPriceCents(0), 0);
});

test('quote for 1 adult + 1 child at 12.00 EUR', () => {
  assert.deepEqual(buildQuote(1200, { adult: 1, child: 1 }), {
    currency: 'EUR',
    adultUnitPriceCents: 1200,
    childUnitPriceCents: 600,
    adultSubtotalCents: 1200,
    childSubtotalCents: 600,
    totalCents: 1800,
  });
});

test('quote multiplies by ticket counts', () => {
  const q = buildQuote(1299, { adult: 2, child: 3 });
  assert.equal(q.adultSubtotalCents, 2598);
  assert.equal(q.childSubtotalCents, 1950);
  assert.equal(q.totalCents, 4548);
});

test('quote with only children', () => {
  const q = buildQuote(1200, { adult: 0, child: 2 });
  assert.equal(q.adultSubtotalCents, 0);
  assert.equal(q.totalCents, 1200);
});
