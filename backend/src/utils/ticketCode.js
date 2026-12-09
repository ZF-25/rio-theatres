const crypto = require('crypto');

// Admission ticket codes for confirmed bookings (shown as a QR code).
//
// Format:  RIO1.<booking reference>.<signature>
// The signature is an HMAC of the reference made with TICKET_SECRET, so
// every booking gets a different code and nobody can make a valid code
// without the secret. Nothing extra is stored in the database: the same
// booking always produces the same code.

const VERSION = 'RIO1';
const SIGNATURE_LENGTH = 32; // base64url characters (192 bits)

let warned = false;
function secret() {
  const value = process.env.TICKET_SECRET;
  if (typeof value === 'string' && value.length >= 32) return value;
  if (!warned) {
    warned = true;
    console.warn('TICKET_SECRET is missing or shorter than 32 characters: ticket QR codes are disabled.');
  }
  return null;
}

function sign(reference, key) {
  return crypto
    .createHmac('sha256', key)
    .update(`ticket:v1:${reference}`)
    .digest('base64url')
    .slice(0, SIGNATURE_LENGTH);
}

// Returns the ticket code for a booking reference, or null when
// TICKET_SECRET is not configured.
function ticketCodeFor(reference) {
  const key = secret();
  if (!key) return null;
  return `${VERSION}.${reference}.${sign(reference, key)}`;
}

// Checks a scanned code. Returns the booking reference when the signature
// is genuine, otherwise null. (Whether the booking is still valid -
// confirmed, screening not cancelled - is checked separately.)
function referenceFromTicketCode(code) {
  const key = secret();
  if (!key || typeof code !== 'string') return null;
  const parts = code.trim().split('.');
  if (parts.length !== 3 || parts[0] !== VERSION || !parts[1]) return null;
  const expected = Buffer.from(sign(parts[1], key));
  const given = Buffer.from(parts[2]);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  return parts[1];
}

module.exports = { ticketCodeFor, referenceFromTicketCode };
