const path = require('path');

require('dotenv').config({
  path: path.resolve(__dirname, '../.env'),
});

function getDatabaseIdentity(connectionString) {
  const url = new URL(connectionString);

  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new Error('Only PostgreSQL connections are allowed.');
  }

  return {
    host: url.hostname.toLowerCase().replace('-pooler', ''),
    database: decodeURIComponent(url.pathname.replace(/^\//, '')),
  };
}

const mainUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;

if (!mainUrl || !testUrl) {
  throw new Error('Both DATABASE_URL and TEST_DATABASE_URL must be configured.');
}

const main = getDatabaseIdentity(mainUrl);
const test = getDatabaseIdentity(testUrl);

if (!/test/i.test(test.database)) {
  throw new Error('Refusing to start: test database name must contain "test".');
}

if (main.host === test.host && main.database === test.database) {
  throw new Error('Refusing to start: test database matches the main database.');
}

process.env.DATABASE_URL = testUrl;
process.env.NODE_ENV = 'test';
process.env.PORT = '5000';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.CSRF_SECRET = 'test-only-csrf-secret-0123456789abcdef';
process.env.TICKET_SECRET = 'test-only-ticket-secret-0123456789abcdef';

console.log(`Starting backend with isolated database: ${test.database}`);

require('../server');
