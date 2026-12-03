
const express = require('express');
const router = express.Router();

const {
  getOwnerOverview,
} = require('../controllers/ownerOverviewController');

const { authenticateUser } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

// Only authenticated owners can access the overview.
router.use(authenticateUser, requireRole('owner'));

router.get('/', getOwnerOverview);

module.exports = router;
