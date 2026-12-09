// Loads backend/.env, then switches the backend to the TEST database and to
// fixed test secrets. Required first by every test file.
//
// Safety: tests create and delete data, so they only ever run against
// TEST_DATABASE_URL, whose database name must contain "test", and never
// against the same URL as DATABASE_URL (the shared team database).
const path = require('path');

require('dotenv').config({ path: path.resolve(__dirname, '../../.env'), quiet: true });

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  console.error('\nTEST_DATABASE_URL is not set in backend/.env.');
  console.error('Create an EMPTY database whose name contains "test" (e.g. rio_test in Neon)');
  console.error('and add: TEST_DATABASE_URL=postgresql://...rio_test?sslmode=require\n');
  process.exit(1);
}

let dbName = '';
try {
  dbName = decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
} catch {
  console.error('\nTEST_DATABASE_URL is not a valid postgresql:// URL.\n');
  process.exit(1);
}
if (!/test/i.test(dbName)) {
  console.error(`\nRefusing to run: the test database "${dbName}" does not contain "test" in its name.`);
  console.error('Tests delete data. Point TEST_DATABASE_URL at a separate test database.\n');
  process.exit(1);
}
if (process.env.DATABASE_URL && process.env.DATABASE_URL.trim() === url.trim()) {
  console.error('\nRefusing to run: TEST_DATABASE_URL is the same as DATABASE_URL.\n');
  process.exit(1);
}

Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: url,
  FRONTEND_URL: 'http://localhost:5173',
  CSRF_SECRET: 'test-only-csrf-secret-0123456789abcdef',
  TICKET_SECRET: 'test-only-ticket-secret-0123456789abcdef',
  // Fake values: Stripe is replaced by tests/helpers/stripe-mock.js and
  // no request ever reaches Stripe.
  STRIPE_SECRET_KEY: 'sk_test_mock',
  STRIPE_WEBHOOK_SECRET: 'whsec_test_mock',
  ALLOW_SIMULATED_PAYMENT: 'false',
  DEFAULT_TICKET_PRICE: '12.00',
});

module.exports = { dbName };
