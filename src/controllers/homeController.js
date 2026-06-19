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

function formatLapTime(seconds) {
  if (seconds == null || seconds <= 0) return null;
  const m = Math.floor(seconds / 60);
  const s = (seconds % 60).toFixed(3).padStart(6, '0');
  return `${m}:${s}`;
}

function formatWinningMargin(seconds) {
  if (seconds == null || seconds <= 0) return null;
  if (seconds >= 120) return '+1 lap';
  return `+${seconds.toFixed(3)}s`;
}

function addStandingsGaps(standings) {
  if (!standings.length) return;
  const leaderPoints = standings[0].points ?? 0;
  standings.forEach((entry) => {
    entry.gap = entry.position === 1 ? null : leaderPoints - entry.points;
  });
}

function resolveCircuitDisplay(location, circuitShortName, countryName) {
  const info = getCircuitInfo(location, circuitShortName);
  if (info) {
    return {
      circuitName: info.circuitName,
      locationLabel: `${info.city}, ${info.country}`,
    };
  }
  const locationLabel = location && countryName
    ? `${location}, ${countryName}`
    : (location || countryName || null);
  return {
    circuitName: circuitShortName || location || null,
    locationLabel,
  };
}

function enrichRaceVenue(race) {
  if (!race) return race;
  const venue = resolveCircuitDisplay(race.location, race.circuitShortName, race.countryName);
  return { ...race, ...venue };
}

const homeController = {
  async showDashboard(req, res, next) {
    try {
      const data = await openf1Service.getDashboardData();

      if (data.nextRace && data.nextRace.dateStart) {
        data.nextRace.dateRangeLabel = formatDateRange(
          data.nextRace.dateStart,
          data.nextRace.dateEnd,
        );
      }

      data.nextRace = enrichRaceVenue(data.nextRace);
      data.lastRace = enrichRaceVenue(data.lastRace);

      if (data.lastRace && data.lastRace.fastestLap) {
        data.lastRace.fastestLap.lapTimeLabel = formatLapTime(
          data.lastRace.fastestLap.lapTimeSeconds,
        );
      }

      if (data.lastRace) {
        data.lastRace.winningMarginLabel = formatWinningMargin(
          data.lastRace.winningMarginSeconds,
        );
      }

      addStandingsGaps(data.driverStandings);
      addStandingsGaps(data.teamStandings);

      const currentRound = data.nextRace
        ? data.nextRace.round
        : data.totalRaces || null;

      res.render('pages/home', {
        title: 'Dashboard',
        active: 'home',
        year: data.year,
        nextRace: data.nextRace,
        completedRaces: data.completedRaces,
        totalRaces: data.totalRaces,
        currentRound,
        driverStandingsTop5: data.driverStandings.slice(0, 5),
        teamStandingsTop5: data.teamStandings.slice(0, 5),
        lastRace: data.lastRace,
      });
    } catch (error) {
      logger.error(`Dashboard failed: ${error.message}`);
      next(error);
    }
  },
};

module.exports = homeController;
