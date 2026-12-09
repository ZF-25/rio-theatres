const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

const {
  pool,
  startServer,
  browser,
  makeUser
} = require('../helpers/app');

describe('Owner cashier management API', () => {
  let server;
  let owner;
  let cashier;
  let inactiveCashier;
  let ownerUser;
  let cashierUser;
  let theaters;

  before(async () => {
    server = await startServer();

    ownerUser = await makeUser('admin');
    cashierUser = await makeUser('cashier');
    cashier = await makeUser('cashier');
    inactiveCashier = await makeUser('cashier');

    await pool.query(
      'UPDATE users SET active = FALSE WHERE user_id = $1',
      [inactiveCashier.id]
    );

    const result = await pool.query(
      'SELECT theater_id, name, city FROM theaters ORDER BY theater_id'
    );

    theaters = result.rows;
    assert.ok(theaters.length >= 2, 'Test database must contain at least two theaters');

    owner = await browser(server.base).start();
    await owner.login(ownerUser);

    const cashierBrowser = await browser(server.base).start();
    await cashierBrowser.login(cashierUser);

    globalThis.__cashierTestBrowser = cashierBrowser;
  });

  after(async () => {
    delete globalThis.__cashierTestBrowser;
    if (server) await server.close();
  });

  it('allows Owner to retrieve the cashier list', async () => {
    const r = await owner.get('/owner/cashiers');

    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.ok(Array.isArray(r.body.data));
    assert.ok(r.body.data.some(c => c.id === String(cashier.id)));

    assert.ok(r.body.meta);
    assert.equal(r.body.meta.page, 1);
    assert.equal(r.body.meta.pageSize, 20);
  });

  it('supports searching cashiers by email', async () => {
    const r = await owner.get(
      `/owner/cashiers?search=${encodeURIComponent(cashier.email)}`
    );

    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.ok(r.body.data.some(c => c.email === cashier.email));
    assert.ok(r.body.data.every(c => c.role === 'cashier'));
  });

  it('filters cashiers by active status', async () => {
    const active = await owner.get('/owner/cashiers?active=true');
    const inactive = await owner.get('/owner/cashiers?active=false');

    assert.equal(active.status, 200);
    assert.equal(inactive.status, 200);

    assert.ok(active.body.data.some(c => c.id === String(cashier.id)));
    assert.ok(active.body.data.every(c => c.active === true));

    assert.ok(inactive.body.data.some(c => c.id === String(inactiveCashier.id)));
    assert.ok(inactive.body.data.every(c => c.active === false));
  });

  it('rejects invalid pagination parameters', async () => {
    const r = await owner.get('/owner/cashiers?page=0');

    assert.equal(r.status, 422);
    assert.equal(r.body.error.code, 'VALIDATION_ERROR');
  });

  it('creates a new cashier account', async () => {
    const email = `new.cashier.${crypto.randomUUID()}@test.example`;

    const r = await owner.post('/owner/cashiers', {
      firstName: 'New',
      lastName: 'Cashier',
      email,
      password: 'SecurePass123'
    });

    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.data.email, email);
    assert.equal(r.body.data.role, 'cashier');
    assert.equal(r.body.data.active, true);

    const dbResult = await pool.query(
      'SELECT role, active, password_hash FROM users WHERE email = $1',
      [email]
    );

    assert.equal(dbResult.rows.length, 1);
    assert.equal(dbResult.rows[0].role, 'cashier');
    assert.equal(dbResult.rows[0].active, true);
    assert.notEqual(dbResult.rows[0].password_hash, 'SecurePass123');
  });

  it('rejects duplicate cashier email addresses', async () => {
    const r = await owner.post('/owner/cashiers', {
      firstName: 'Duplicate',
      lastName: 'Cashier',
      email: cashier.email,
      password: 'SecurePass123'
    });

    assert.equal(r.status, 409);
    assert.equal(r.body.error.code, 'EMAIL_IN_USE');
  });

  it('rejects cashier creation without a valid CSRF token', async () => {
    const r = await owner.post('/owner/cashiers', {
      firstName: 'No',
      lastName: 'Csrf',
      email: `no.csrf.${crypto.randomUUID()}@test.example`,
      password: 'SecurePass123'
    }, { csrf: false });

    assert.equal(r.status, 403);
    assert.equal(r.body.error.code, 'CSRF_INVALID');
  });

  it('returns the assigned theaters for a cashier', async () => {
    const r = await owner.get(`/owner/cashiers/${cashier.id}/theaters`);

    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(r.body.data, []);
  });

  it('assigns a cashier to one theater', async () => {
    const theater = theaters[0];

    const r = await owner.put(
      `/owner/cashiers/${cashier.id}/theaters`,
      { theaterId: theater.theater_id }
    );

    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.length, 1);
    assert.equal(r.body.data[0].id, theater.theater_id);

    const dbResult = await pool.query(
      'SELECT theater_id FROM cashier_theaters WHERE cashier_id = $1',
      [cashier.id]
    );

    assert.equal(dbResult.rows.length, 1);
    assert.equal(dbResult.rows[0].theater_id, theater.theater_id);
  });

  it('replaces the previous theater assignment', async () => {
    const firstTheater = theaters[0];
    const secondTheater = theaters[1];

    await owner.put(
      `/owner/cashiers/${cashier.id}/theaters`,
      { theaterId: firstTheater.theater_id }
    );

    const r = await owner.put(
      `/owner/cashiers/${cashier.id}/theaters`,
      { theaterId: secondTheater.theater_id }
    );

    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.length, 1);
    assert.equal(r.body.data[0].id, secondTheater.theater_id);

    const dbResult = await pool.query(
      'SELECT theater_id FROM cashier_theaters WHERE cashier_id = $1',
      [cashier.id]
    );

    assert.equal(dbResult.rows.length, 1);
    assert.equal(dbResult.rows[0].theater_id, secondTheater.theater_id);
  });

  it('rejects assignment to a theater that does not exist', async () => {
    const r = await owner.put(
      `/owner/cashiers/${cashier.id}/theaters`,
      { theaterId: 999999999 }
    );

    assert.equal(r.status, 422);
    assert.equal(r.body.error.code, 'INVALID_THEATER_IDS');
  });

  it('activates and deactivates a cashier account', async () => {
    const deactivate = await owner.patch(
      `/owner/cashiers/${cashier.id}`,
      { active: false }
    );

    assert.equal(deactivate.status, 200);
    assert.equal(deactivate.body.data.active, false);

    const activate = await owner.patch(
      `/owner/cashiers/${cashier.id}`,
      { active: true }
    );

    assert.equal(activate.status, 200);
    assert.equal(activate.body.data.active, true);

    const dbResult = await pool.query(
      'SELECT active FROM users WHERE user_id = $1',
      [cashier.id]
    );

    assert.equal(dbResult.rows[0].active, true);
  });

  it('rejects an invalid active status', async () => {
    const r = await owner.patch(
      `/owner/cashiers/${cashier.id}`,
      { active: 'false' }
    );

    assert.equal(r.status, 422);
    assert.equal(r.body.error.code, 'VALIDATION_ERROR');
  });

  it('does not allow a cashier to access Owner cashier management', async () => {
    const r = await globalThis.__cashierTestBrowser.get('/owner/cashiers');

    assert.equal(r.status, 403);
  });

  it('does not allow a guest to access Owner cashier management', async () => {
    const guest = await browser(server.base).start();
    const r = await guest.get('/owner/cashiers');

    assert.equal(r.status, 401);
  });

  it('supports successful cashier pagination', async () => {
    const r = await owner.get('/owner/cashiers?page=1&pageSize=1');

    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.length, 1);
    assert.equal(r.body.meta.page, 1);
    assert.equal(r.body.meta.pageSize, 1);
    assert.ok(r.body.meta.totalItems >= 1);
    assert.ok(r.body.meta.totalPages >= 1);
  });

  it('rejects an invalid active filter', async () => {
    const r = await owner.get('/owner/cashiers?active=yes');

    assert.equal(r.status, 422);
    assert.equal(r.body.error.code, 'VALIDATION_ERROR');
  });

  it('rejects cashier creation with missing required fields', async () => {
    const r = await owner.post('/owner/cashiers', {
      firstName: 'Incomplete'
    });

    assert.equal(r.status, 422);
    assert.equal(r.body.error.code, 'VALIDATION_ERROR');
    assert.ok(r.body.error.fieldErrors.email);
    assert.ok(r.body.error.fieldErrors.password);
  });

  it('rejects an invalid email address', async () => {
    const r = await owner.post('/owner/cashiers', {
      firstName: 'Invalid',
      lastName: 'Email',
      email: 'not-an-email',
      password: 'SecurePass123'
    });

    assert.equal(r.status, 422);
    assert.equal(r.body.error.code, 'VALIDATION_ERROR');
    assert.ok(r.body.error.fieldErrors.email);
  });

  it('rejects a password shorter than eight characters', async () => {
    const r = await owner.post('/owner/cashiers', {
      firstName: 'Short',
      lastName: 'Password',
      email: `short.password.${crypto.randomUUID()}@test.example`,
      password: '1234567'
    });

    assert.equal(r.status, 422);
    assert.equal(r.body.error.code, 'VALIDATION_ERROR');
    assert.ok(r.body.error.fieldErrors.password);
  });

  it('rejects unknown fields when creating a cashier', async () => {
    const r = await owner.post('/owner/cashiers', {
      firstName: 'Unknown',
      lastName: 'Field',
      email: `unknown.field.${crypto.randomUUID()}@test.example`,
      password: 'SecurePass123',
      role: 'admin'
    });

    assert.equal(r.status, 422);
    assert.equal(r.body.error.code, 'VALIDATION_ERROR');
    assert.ok(r.body.error.details.unknownFields.includes('role'));
  });

  it('rejects an invalid cashier ID when retrieving assigned theaters', async () => {
    const r = await owner.get('/owner/cashiers/0/theaters');

    assert.equal(r.status, 422);
    assert.equal(r.body.error.code, 'VALIDATION_ERROR');
  });

  it('returns 404 when retrieving theaters for a nonexistent cashier', async () => {
    const r = await owner.get('/owner/cashiers/999999999/theaters');

    assert.equal(r.status, 404);
    assert.equal(r.body.error.code, 'CASHIER_NOT_FOUND');
  });

  it('returns 404 when updating a nonexistent cashier', async () => {
    const r = await owner.patch('/owner/cashiers/999999999', {
      active: false
    });

    assert.equal(r.status, 404);
    assert.equal(r.body.error.code, 'CASHIER_NOT_FOUND');
  });

});
