
const pool = require('../config/db');
const { TIME_ZONE } = require('./cinemaService');
const { seatStatusSql } = require('./seatStatus');

async function getOwnerOverview(date) {
  const { rows } = await pool.query(
    `
      SELECT
        (
          SELECT COUNT(*)::int
          FROM screenings s
          WHERE s.status = 'scheduled'
            AND (s.start_time AT TIME ZONE '${TIME_ZONE}')::date = $1::date
        ) AS screening_count,

        (
          SELECT COUNT(*)::int
          FROM bookings b
          JOIN screenings s ON s.screening_id = b.screening_id
          WHERE (s.start_time AT TIME ZONE '${TIME_ZONE}')::date = $1::date
        ) AS booking_count,

        (
          SELECT COUNT(*)::int
          FROM screenings s
          JOIN seats se ON se.room_id = s.room_id
          WHERE s.status = 'scheduled'
            AND s.start_time > NOW()
            AND (s.start_time AT TIME ZONE '${TIME_ZONE}')::date = $1::date
            AND ${seatStatusSql('s.screening_id', 'se')} = 'available'
        ) AS available_seat_count
    `,
    [date]
  );

  return {
    date,
    screeningCount: rows[0].screening_count,
    bookingCount: rows[0].booking_count,
    availableSeatCount: rows[0].available_seat_count,
  };
}

module.exports = { getOwnerOverview };
