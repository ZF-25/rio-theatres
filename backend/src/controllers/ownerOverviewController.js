
const ownerOverviewService = require('../services/ownerOverviewService');
const { calendarDate } = require('../utils/validate');
const { sendData, noStore } = require('../utils/respond');

// GET /api/v1/owner/overview?date=YYYY-MM-DD
async function getOwnerOverview(req, res) {
  const date = calendarDate(req.query.date);

  const overview = await ownerOverviewService.getOwnerOverview(date);

  noStore(res);
  sendData(res, overview);
}

module.exports = { getOwnerOverview };
