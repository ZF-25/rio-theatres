const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

const {
  pool,
  startServer,
  browser,
  makeUser,
  freeSeats,
  seatStatus
} = require('../helpers/app');

describe('Staff reservations API', () => {
  let server;
  let owner;
  let cashier;
  let ownerUser;
  let cashierUser;
  let screenings;

  before(async () => {
    server = await startServer();
    ownerUser = await makeUser('admin');
    cashierUser = await makeUser('cashier');

    const result = await pool.query(`
      SELECT DISTINCT ON (r.theater_id)
             sc.screening_id::text AS id,
             sc.room_id,
             r.theater_id
        FROM screenings sc
        JOIN rooms r ON r.room_id = sc.room_id
       WHERE sc.start_time > NOW() + INTERVAL '1 day'
         AND sc.status = 'scheduled'
       ORDER BY r.theater_id, sc.start_time, sc.screening_id
       LIMIT 2
    `);

    screenings = result.rows;
    assert.equal(screenings.length, 2,
      'Test database must contain future screenings in two theaters');

    await pool.query(
      'INSERT INTO cashier_theaters (cashier_id, theater_id) VALUES ($1, $2)',
      [cashierUser.id, screenings[0].theater_id]
    );

    owner = await browser(server.base).start();
    await owner.login(ownerUser);

    cashier = await browser(server.base).start();
    await cashier.login(cashierUser);
  });

  after(async () => {
    if (server) await server.close();
  });

  async function createReservation(
    client = owner,
    screening = screenings[0],
    customerName = 'Test Customer'
  ) {
    const seatIds = await freeSeats(server.base, screening.id, 1);

    const response = await client.post('/staff/reservations', {
      screeningId: screening.id,
      seatIds,
      customerName,
      note: 'Created by automated test'
    });

    assert.equal(response.status, 201, JSON.stringify(response.body));
    return response.body.data;
  }

  it('allows Owner to create a staff reservation', async () => {
    const reservation = await createReservation();

    assert.ok(reservation.id);
    assert.match(reservation.reference, /^RES-[A-F0-9]+$/);
    assert.equal(reservation.status, 'active');
    assert.equal(reservation.version, 1);
    assert.equal(reservation.customerName, 'Test Customer');
    assert.equal(reservation.seats.length, 1);

    const result = await pool.query(
      'SELECT status, created_by FROM staff_reservations WHERE reservation_id = $1',
      [Number(reservation.id)]
    );

    assert.equal(result.rows[0].status, 'active');
    assert.equal(result.rows[0].created_by, ownerUser.id);
  });

  it('allows Owner to retrieve a reservation by ID', async () => {
    const reservation = await createReservation();
    const response = await owner.get(`/staff/reservations/${reservation.id}`);

    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.data.id, reservation.id);
    assert.equal(response.body.data.reference, reservation.reference);
    assert.equal(response.body.data.seats.length, 1);
  });

  it('rejects duplicate seat IDs during creation', async () => {
    const [seatId] = await freeSeats(server.base, screenings[0].id, 1);

    const response = await owner.post('/staff/reservations', {
      screeningId: screenings[0].id,
      seatIds: [seatId, seatId],
      customerName: 'Duplicate Seat'
    });

    assert.equal(response.status, 422);
    assert.equal(response.body.error.code, 'VALIDATION_ERROR');
  });

  it('rejects creation without a valid CSRF token', async () => {
    const [seatId] = await freeSeats(server.base, screenings[0].id, 1);

    const response = await owner.post('/staff/reservations', {
      screeningId: screenings[0].id,
      seatIds: [seatId],
      customerName: 'Missing CSRF'
    }, { csrf: false });

    assert.equal(response.status, 403);
    assert.equal(response.body.error.code, 'CSRF_INVALID');
  });

  it('allows Owner to edit customer details and replace seats', async () => {
    const reservation = await createReservation();
    const oldSeatId = reservation.seats[0].id;
    const [newSeatId] = await freeSeats(server.base, screenings[0].id, 1);

    const response = await owner.patch(`/staff/reservations/${reservation.id}`, {
      seatIds: [newSeatId],
      customerName: 'Updated Customer',
      note: 'Updated note',
      version: reservation.version
    });

    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.data.customerName, 'Updated Customer');
    assert.equal(response.body.data.note, 'Updated note');
    assert.equal(response.body.data.version, reservation.version + 1);
    assert.deepEqual(response.body.data.seats.map(s => s.id), [newSeatId]);

    const history = await pool.query(`
      SELECT seat_id, is_active, is_current
        FROM staff_reservation_seats
       WHERE reservation_id = $1
       ORDER BY reservation_seat_id
    `, [Number(reservation.id)]);

    const oldSeat = history.rows.find(r => String(r.seat_id) === oldSeatId);
    const newSeat = history.rows.find(r => String(r.seat_id) === newSeatId);

    assert.equal(oldSeat.is_active, false);
    assert.equal(oldSeat.is_current, false);
    assert.equal(newSeat.is_active, true);
    assert.equal(newSeat.is_current, true);
  });

  it('rejects an update with a stale reservation version', async () => {
    const reservation = await createReservation();
    const [newSeatId] = await freeSeats(server.base, screenings[0].id, 1);

    const first = await owner.patch(`/staff/reservations/${reservation.id}`, {
      seatIds: reservation.seats.map(s => s.id),
      customerName: 'First Update',
      note: reservation.note,
      version: reservation.version
    });

    assert.equal(first.status, 200);

    const stale = await owner.patch(`/staff/reservations/${reservation.id}`, {
      seatIds: [newSeatId],
      customerName: 'Stale Update',
      note: 'Should not be saved',
      version: reservation.version
    });

    assert.equal(stale.status, 409);
    assert.equal(stale.body.error.code, 'RESERVATION_CHANGED');
  });

  it('does not increment the version when an update changes nothing', async () => {
    const reservation = await createReservation();

    const response = await owner.patch(`/staff/reservations/${reservation.id}`, {
      seatIds: reservation.seats.map(s => s.id),
      customerName: reservation.customerName,
      note: reservation.note,
      version: reservation.version
    });

    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.data.version, reservation.version);
  });

  it('cancels a reservation, releases seats and preserves seat history', async () => {
    const reservation = await createReservation();
    const seatId = reservation.seats[0].id;

    const response = await owner.post(
      `/staff/reservations/${reservation.id}/cancel`,
      { version: reservation.version }
    );

    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.data.status, 'cancelled');
    assert.equal(response.body.data.cancellationReason, 'staff_cancelled');
    assert.equal(response.body.data.version, reservation.version + 1);
    assert.equal(response.body.data.seats.length, 1);
    assert.equal(response.body.data.seats[0].id, seatId);

    const result = await pool.query(`
      SELECT is_active, is_current
        FROM staff_reservation_seats
       WHERE reservation_id = $1 AND seat_id = $2
    `, [Number(reservation.id), Number(seatId)]);

    assert.equal(result.rows[0].is_active, false);
    assert.equal(result.rows[0].is_current, true);
    assert.equal(
      await seatStatus(server.base, reservation.screeningId, seatId),
      'available'
    );
  });

  it('allows repeated cancellation without changing the result', async () => {
    const reservation = await createReservation();

    const first = await owner.post(
      `/staff/reservations/${reservation.id}/cancel`,
      { version: reservation.version }
    );

    assert.equal(first.status, 200);

    const second = await owner.post(
      `/staff/reservations/${reservation.id}/cancel`,
      { version: reservation.version }
    );

    assert.equal(second.status, 200, JSON.stringify(second.body));
    assert.equal(second.body.data.status, 'cancelled');
    assert.equal(second.body.data.version, first.body.data.version);
  });

  it('does not allow editing a cancelled reservation', async () => {
    const reservation = await createReservation();

    await owner.post(`/staff/reservations/${reservation.id}/cancel`, {
      version: reservation.version
    });

    const response = await owner.patch(`/staff/reservations/${reservation.id}`, {
      seatIds: reservation.seats.map(s => s.id),
      customerName: reservation.customerName,
      note: reservation.note,
      version: reservation.version + 1
    });

    assert.equal(response.status, 409);
    assert.equal(response.body.error.code, 'RESERVATION_CANCELLED');
  });

  it('allows Cashier to create a reservation in the assigned theater', async () => {
    const reservation = await createReservation(
      cashier,
      screenings[0],
      'Cashier Customer'
    );

    assert.equal(reservation.status, 'active');
    assert.equal(reservation.createdBy.id, String(cashierUser.id));
  });

  it('denies Cashier access to a reservation in another theater', async () => {
    const reservation = await createReservation(
      owner,
      screenings[1],
      'Other Theater Customer'
    );

    const response = await cashier.get(
      `/staff/reservations/${reservation.id}`
    );

    assert.equal(response.status, 404);
    assert.equal(response.body.error.code, 'NOT_FOUND');
  });

  it('denies Cashier creation in an unassigned theater', async () => {
    const [seatId] = await freeSeats(server.base, screenings[1].id, 1);

    const response = await cashier.post('/staff/reservations', {
      screeningId: screenings[1].id,
      seatIds: [seatId],
      customerName: 'Unauthorized Cashier'
    });

    assert.equal(response.status, 403);
    assert.equal(response.body.error.code, 'THEATER_ACCESS_DENIED');
  });

  it('filters reservations by customer name and status', async () => {
    const customerName = `Search-${crypto.randomUUID().slice(0, 8)}`;
    const reservation = await createReservation(
      owner,
      screenings[0],
      customerName
    );

    const response = await owner.get(
      `/staff/reservations?search=${encodeURIComponent(customerName)}&status=active`
    );

    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.ok(response.body.data.some(item => item.id === reservation.id));
    assert.ok(response.body.data.every(item => item.status === 'active'));
  });

  it('rejects invalid reservation list filters and pagination', async () => {
    const invalidStatus = await owner.get('/staff/reservations?status=pending');
    assert.equal(invalidStatus.status, 422);
    assert.equal(invalidStatus.body.error.code, 'VALIDATION_ERROR');

    const invalidPage = await owner.get('/staff/reservations?page=0');
    assert.equal(invalidPage.status, 422);
    assert.equal(invalidPage.body.error.code, 'VALIDATION_ERROR');
  });

  it('does not allow a guest to access staff reservations', async () => {
    const guest = await browser(server.base).start();
    const response = await guest.get('/staff/reservations');

    assert.equal(response.status, 401);
  });

 
  it('filters reservations by cinemaId', async () => {
    const reservationInOtherCinema = await createReservation(
      owner,
      screenings[0],
      'Other Cinema Customer'
    );

    const targetReservation = await createReservation(
      owner,
      screenings[1],
      'Target Cinema Customer'
    );

    const response = await owner.get(
      `/staff/reservations?cinemaId=${screenings[1].theater_id}`
    );

    assert.equal(response.status, 200, JSON.stringify(response.body));

    const returnedIds = response.body.data.map(item => item.id);

    assert.ok(returnedIds.includes(targetReservation.id));
    assert.ok(!returnedIds.includes(reservationInOtherCinema.id));
  });

  it('filters reservations by screeningId', async () => {
    const reservation = await createReservation(
      owner,
      screenings[1],
      'Screening Filter Customer'
    );

    const response = await owner.get(
      `/staff/reservations?screeningId=${screenings[1].id}`
    );

    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.ok(
      response.body.data.some(item => item.id === reservation.id)
    );
    assert.ok(
      response.body.data.every(
        item => item.screeningId === screenings[1].id
      )
    );
  });

  it('filters reservations by screening date in Helsinki timezone', async () => {
    const reservation = await createReservation(
      owner,
      screenings[0],
      'Date Filter Customer'
    );

    const dateResult = await pool.query(
      `SELECT (start_time AT TIME ZONE 'Europe/Helsinki')::date::text AS local_date
         FROM screenings
        WHERE screening_id = $1`,
      [Number(screenings[0].id)]
    );

    const localDate = dateResult.rows[0].local_date;

    const response = await owner.get(
      `/staff/reservations?date=${localDate}`
    );

    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.ok(
      response.body.data.some(item => item.id === reservation.id)
    );
  });

  it('supports successful reservation pagination', async () => {
    const first = await createReservation(
      owner,
      screenings[0],
      'Pagination Customer One'
    );

    const second = await createReservation(
      owner,
      screenings[0],
      'Pagination Customer Two'
    );

    const pageOne = await owner.get(
      '/staff/reservations?page=1&pageSize=1'
    );

    const pageTwo = await owner.get(
      '/staff/reservations?page=2&pageSize=1'
    );

    assert.equal(pageOne.status, 200, JSON.stringify(pageOne.body));
    assert.equal(pageTwo.status, 200, JSON.stringify(pageTwo.body));

    assert.equal(pageOne.body.data.length, 1);
    assert.equal(pageTwo.body.data.length, 1);

    assert.equal(pageOne.body.meta.page, 1);
    assert.equal(pageTwo.body.meta.page, 2);
    assert.equal(pageOne.body.meta.pageSize, 1);
    assert.ok(pageOne.body.meta.totalItems >= 2);
    assert.ok(pageOne.body.meta.totalPages >= 2);

    const returnedIds = [
      pageOne.body.data[0].id,
      pageTwo.body.data[0].id
    ];

    assert.ok(returnedIds.includes(first.id));
    assert.ok(returnedIds.includes(second.id));
  });

  it('supports searching reservations by reference', async () => {
    const reservation = await createReservation(
      owner,
      screenings[0],
      'Reference Search Customer'
    );

    const response = await owner.get(
      `/staff/reservations?search=${encodeURIComponent(reservation.reference)}`
    );

    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.ok(
      response.body.data.some(item => item.id === reservation.id)
    );
  });

});
