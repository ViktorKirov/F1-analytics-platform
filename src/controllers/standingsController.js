'use strict';

const openf1Service = require('../services/openf1Service');
const logger = require('../utils/logger');

const standingsController = {
  async showStandingsPage(req, res, next) {
    try {
      const { driverStandings, teamStandings, year } = await openf1Service.getStandingsData();

      res.render('pages/standings', {
        title: 'Standings',
        active: 'standings',
        driverStandings,
        teamStandings,
        year,
      });
    } catch (error) {
      logger.error(`Standings page failed: ${error.message}`);
      next(error);
    }
  },
};

module.exports = standingsController;
