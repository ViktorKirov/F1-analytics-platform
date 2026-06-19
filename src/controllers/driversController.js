'use strict';

const openf1Service = require('../services/openf1Service');
const logger = require('../utils/logger');

const driversController = {
  async showDriversPage(req, res, next) {
    try {
      const latestRaw = await openf1Service.getSessions({ session_key: 'latest' });
      const latestSession = Array.isArray(latestRaw) && latestRaw.length ? latestRaw[0] : null;
      const year = latestSession ? latestSession.year : new Date().getFullYear();

      res.render('pages/drivers', {
        title: 'Drivers',
        active: 'drivers',
        year,
      });
    } catch (error) {
      next(error);
    }
  },

  async showDriverDetails(req, res, next) {
    try {
      const driverNumber = Number.parseInt(req.params.driverNumber, 10);
      if (Number.isNaN(driverNumber)) {
        const error = new Error('Invalid driver number.');
        error.status = 404;
        return next(error);
      }

      const driver = await openf1Service.getDriverByNumber(driverNumber);
      if (!driver) {
        const error = new Error(`Driver #${driverNumber} could not be found.`);
        error.status = 404;
        return next(error);
      }

      // optional — page still renders without season stats
      let recentSessions = [];
      let standing = null;
      let wins = 0;
      let podiums = 0;
      try {
        ({ recentSessions, standing, wins, podiums } = await openf1Service.getDriverSeasonData(driverNumber));
      } catch (err) {
        logger.warn(`Season data unavailable for #${driverNumber}: ${err.message}`);
      }

      res.render('pages/driver-details', {
        title: driver.fullName,
        active: 'drivers',
        driver,
        recentSessions,
        standing,
        wins,
        podiums,
      });
    } catch (error) {
      next(error);
    }
  },

  async getDriversData(req, res) {
    try {
      const drivers = await openf1Service.getCurrentDrivers();
      res.json({ drivers });
    } catch (error) {
      // JSON endpoint — don't forward to the HTML error handler
      const status = error.status || 502;
      logger.error(`Drivers API failed: ${error.message}`);
      res.status(status).json({
        error: 'Unable to load driver data from OpenF1. Please try again.',
      });
    }
  },
};

module.exports = driversController;
