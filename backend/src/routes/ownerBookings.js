const express = require('express');
const router = express.Router();

const {
  listOwnerBookings,
  getOwnerBooking,
} = require('../controllers/bookingController');

const { authenticateUser } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

// All routes require an authenticated owner (database role: admin).
router.use(authenticateUser, requireRole('owner'));

router.get('/', listOwnerBookings);
router.get('/:reference', getOwnerBooking);

module.exports = router;