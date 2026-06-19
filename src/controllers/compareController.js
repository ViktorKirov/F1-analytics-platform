'use strict';

const openf1Service = require('../services/openf1Service');
const logger = require('../utils/logger');

function parseDriverNumber(value) {
  const num = Number.parseInt(value, 10);
  return Number.isNaN(num) ? null : num;
}

function formatLapTime(seconds) {
  if (seconds == null || seconds <= 0 || Number.isNaN(seconds)) return null;
  const m = Math.floor(seconds / 60);
  const s = (seconds % 60).toFixed(3).padStart(6, '0');
  return `${m}:${s}`;
}

function formatGap(gap) {
  if (gap == null) return null;
  if (typeof gap === 'string') return gap;
  return `${gap.toFixed(3)}s`;
}

function formatPositionChange(change) {
  if (change == null) return null;
  if (change > 0) return `+${change}`;
  if (change < 0) return String(change);
  return '0';
}

function enrichDriverRow(row) {
  if (!row) return null;
  return {
    ...row,
    bestLapFormatted: formatLapTime(row.bestLap),
    durationFormatted: formatLapTime(row.duration),
    q1Formatted: formatLapTime(row.q1),
    q2Formatted: formatLapTime(row.q2),
    q3Formatted: formatLapTime(row.q3),
    gapToLeaderFormatted: formatGap(row.gapToLeader),
    positionChangeFormatted: formatPositionChange(row.positionChange),
  };
}

const compareController = {
  
  async showPage(req, res, next) {
    try {
      const latestRaw = await openf1Service.getSessions({ session_key: 'latest' });
      const latestSession = Array.isArray(latestRaw) && latestRaw[0] ? latestRaw[0] : null;
      const year = latestSession ? latestSession.year : new Date().getFullYear();

      const [drivers, calendar] = await Promise.all([
        openf1Service.getCurrentDrivers(),
        openf1Service.getCalendarData(year),
      ]);

      const compareSessions = ['Qualifying', 'Sprint Qualifying', 'Sprint', 'Race'];
      const meetings = calendar.meetings
        .filter((m) => m.isCompleted)
        .map((m) => ({
          meetingKey: m.meetingKey,
          meetingName: m.meetingName,
          location: m.location,
          countryName: m.countryName,
          round: m.round,
          sessions: m.sessions
            .filter((s) => compareSessions.includes(s.sessionName))
            .sort(
              (a, b) => compareSessions.indexOf(a.sessionName)
                - compareSessions.indexOf(b.sessionName),
            )
            .map((s) => ({
              sessionKey: s.sessionKey,
              sessionName: s.sessionName,
              sessionType: s.sessionType,
            })),
        }))
        .filter((m) => m.sessions.length > 0)
        .sort((a, b) => b.round - a.round);

      res.render('pages/compare', {
        title: 'Driver Comparison',
        active: 'compare',
        year,
        drivers,
        meetings,
      });
    } catch (error) {
      logger.error(`Compare page failed: ${error.message}`);
      next(error);
    }
  },

  
  async getSeasonData(req, res) {
    const d1 = parseDriverNumber(req.query.d1);
    const d2 = parseDriverNumber(req.query.d2);

    if (d1 == null || d2 == null) {
      return res.status(400).json({ error: 'Invalid driver numbers.' });
    }
    if (d1 === d2) {
      return res.status(400).json({ error: 'Please select two different drivers.' });
    }

    try {
      const data = await openf1Service.getSeasonComparisonData(d1, d2);
      res.json(data);
    } catch (error) {
      logger.error(`Compare season API failed (d1=${d1}, d2=${d2}): ${error.message}`);
      res.status(error.status || 502).json({ error: 'Unable to load season comparison. Please try again.' });
    }
  },

  
  async getRaceData(req, res) {
    const sessionKey = parseDriverNumber(req.query.session_key);
    const d1 = parseDriverNumber(req.query.d1);
    const d2 = parseDriverNumber(req.query.d2);

    if (sessionKey == null || d1 == null || d2 == null) {
      return res.status(400).json({ error: 'Invalid session_key or driver numbers.' });
    }
    if (d1 === d2) {
      return res.status(400).json({ error: 'Please select two different drivers.' });
    }

    try {
      const data = await openf1Service.getCompareSessionData(sessionKey, d1, d2);

      const payload = {
        ...data,
        d1: enrichDriverRow(data.d1),
        d2: enrichDriverRow(data.d2),
      };

      res.json(payload);
    } catch (error) {
      logger.error(`Compare race API failed (session=${sessionKey}): ${error.message}`);
      res.status(error.status || 502).json({ error: 'Unable to load session comparison. Please try again.' });
    }
  },
};

module.exports = compareController;
