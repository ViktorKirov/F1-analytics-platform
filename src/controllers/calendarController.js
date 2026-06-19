'use strict';

const openf1Service = require('../services/openf1Service');
const logger = require('../utils/logger');
const { getCircuitInfo } = require('../utils/circuitMap');

function formatDateRange(start, end) {
  if (!start) return null;
  const optsYear = { day: 'numeric', month: 'short', year: 'numeric' };
  if (!end || start.toDateString() === end.toDateString()) {
    return start.toLocaleDateString('en-GB', optsYear);
  }
  const startFmt =
    start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()
      ? start.toLocaleDateString('en-GB', { day: 'numeric' })
      : start.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const endFmt = end.toLocaleDateString('en-GB', optsYear);
  return `${startFmt}–${endFmt}`;
}

const calendarController = {
  async showCalendarPage(req, res, next) {
    try {
      const year = Number.parseInt(req.query.year, 10) || new Date().getFullYear();
      const { meetings, summary } = await openf1Service.getCalendarData(year);

      meetings.forEach((m) => {
        m.dateRangeLabel = formatDateRange(m.dateStart, m.dateEnd);
        const circuitInfo = getCircuitInfo(m.location, m.circuitShortName);
        m.circuitName = (circuitInfo && circuitInfo.circuitName) || m.circuitShortName || null;
      });

      if (summary.nextRace) {
        if (summary.nextRace.dateStart) {
          summary.nextRace.dateLabel = summary.nextRace.dateStart.toLocaleDateString('en-GB', {
            day: 'numeric',
            month: 'short',
          });
          summary.nextRace.dateRangeLabel = formatDateRange(
            summary.nextRace.dateStart,
            summary.nextRace.dateEnd,
          );
        }
      }

      res.render('pages/calendar', {
        title: 'Race Calendar',
        active: 'calendar',
        year,
        meetings,
        summary,
      });
    } catch (error) {
      logger.error(`Calendar page failed: ${error.message}`);
      next(error);
    }
  },
};

module.exports = calendarController;
