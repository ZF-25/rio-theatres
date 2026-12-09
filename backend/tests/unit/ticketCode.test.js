// Signed QR ticket codes (utils/ticketCode.js). No database needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

process.env.TICKET_SECRET = 'unit-test-ticket-secret-0123456789abcdef';
const { ticketCodeFor, referenceFromTicketCode } = require('../../src/utils/ticketCode');

const FORMAT = /^RIO1\.RIO-[A-Z0-9]+\.[A-Za-z0-9_-]{32}$/;

test('a booking reference gets a signed code in the RIO1 format', () => {
  const code = ticketCodeFor('RIO-ABC12345');
  assert.match(code, FORMAT);
  assert.equal(code.split('.')[1], 'RIO-ABC12345');
});

test('the same booking always gets the same code', () => {
  assert.equal(ticketCodeFor('RIO-ABC12345'), ticketCodeFor('RIO-ABC12345'));
});

test('different bookings get different codes', () => {
  assert.notEqual(ticketCodeFor('RIO-ABC12345'), ticketCodeFor('RIO-ABC12346'));
});

test('a genuine code verifies back to its booking reference', () => {
  assert.equal(referenceFromTicketCode(ticketCodeFor('RIO-ABC12345')), 'RIO-ABC12345');
});

test('changed, swapped or forged codes are rejected', () => {
  const code = ticketCodeFor('RIO-ABC12345');
  const last = code.slice(-1);
  assert.equal(referenceFromTicketCode(code.slice(0, -1) + (last === 'A' ? 'B' : 'A')), null);
  assert.equal(referenceFromTicketCode(code.replace('RIO-ABC12345', 'RIO-ABC99999')), null);
  const forged = 'RIO1.RIO-ABC12345.' + crypto.createHmac('sha256', 'another-secret-another-secret-another')
    .update('ticket:v1:RIO-ABC12345').digest('base64url').slice(0, 32);
  assert.equal(referenceFromTicketCode(forged), null);
  assert.equal(referenceFromTicketCode('hello'), null);
  assert.equal(referenceFromTicketCode(null), null);
});
