'use strict';

const openf1Service = require('../services/openf1Service');
const logger = require('../utils/logger');

function formatLapTime(seconds) {
  if (seconds == null || seconds <= 0) return null;
  const m = Math.floor(seconds / 60);
  const s = (seconds % 60).toFixed(3).padStart(6, '0');
  return `${m}:${s}`;
}

function formatSectorTime(seconds) {
  if (seconds == null || seconds <= 0) return null;
  return seconds.toFixed(3);
}

function buildSectorBreakdown(lap) {
  const raw = [
    { sector: 1, duration: lap.duration_sector_1 },
    { sector: 2, duration: lap.duration_sector_2 },
    { sector: 3, duration: lap.duration_sector_3 },
  ];

  const valid = raw.filter((s) => s.duration != null && s.duration > 0);
  const total = valid.reduce((sum, s) => sum + s.duration, 0);

  const sectors = raw.map((s) => ({
    sector: s.sector,
    duration: s.duration ?? null,
    timeFormatted: formatSectorTime(s.duration),
    percentage: s.duration != null && s.duration > 0 && total > 0
      ? Math.round((s.duration / total) * 1000) / 10
      : null,
  }));

  return {
    available: valid.length === 3 && total > 0,
    sectors,
    totalDuration: total > 0 ? total : null,
  };
}

function countBrakingZones(brake) {
  let zones = 0;
  let inBrake = false;
  brake.forEach((value) => {
    const on = value > 0;
    if (on && !inBrake) zones += 1;
    inBrake = on;
  });
  return zones;
}

function buildLapProgress(length) {
  if (length <= 1) return [0];
  return Array.from({ length }, (_, i) =>
    Math.round((i / (length - 1)) * 100),
  );
}

const TELEMETRY_SESSION_ORDER = ['Qualifying', 'Sprint Qualifying', 'Sprint', 'Race'];

function getTelemetrySessionName(session) {
  const type = (session.session_type || '').trim();
  const name = (session.session_name || session.session_type || '').trim();

  if (type === 'Qualifying' && name !== 'Sprint Qualifying') return 'Qualifying';
  if (name === 'Sprint Qualifying') return 'Sprint Qualifying';
  if (name === 'Sprint') return 'Sprint';
  if (type === 'Race' && name !== 'Sprint') return 'Race';
  return null;
}

const telemetryController = {
  
  async showPage(req, res, next) {
    try {
      const latestRaw = await openf1Service.getSessions({ session_key: 'latest' });
      const latestSession = Array.isArray(latestRaw) && latestRaw[0] ? latestRaw[0] : null;
      const year = latestSession ? latestSession.year : new Date().getFullYear();
      const now = Date.now();

      const [rawMeetings, rawSessions] = await Promise.all([
        openf1Service.getMeetings({ year }),
        openf1Service.getSessions({ year }),
      ]);

      const meetings = Array.isArray(rawMeetings) ? rawMeetings : [];
      const sessions = Array.isArray(rawSessions) ? rawSessions : [];

      const sessionsByMeeting = new Map();
      sessions.forEach((s) => {
        if (!sessionsByMeeting.has(s.meeting_key)) sessionsByMeeting.set(s.meeting_key, []);
        sessionsByMeeting.get(s.meeting_key).push(s);
      });

      const raceMeetingKeys = new Set(
        sessions
          .filter((s) => (s.session_type || '').trim() === 'Race')
          .map((s) => s.meeting_key),
      );

      const roundByMeeting = new Map();
      meetings
        .filter((m) => m.meeting_key != null && raceMeetingKeys.has(m.meeting_key))
        .sort((a, b) => new Date(a.date_start) - new Date(b.date_start))
        .forEach((m, idx) => {
          roundByMeeting.set(m.meeting_key, idx + 1);
        });

      const weekends = meetings
        .map((m) => {
          const weekendSessions = (sessionsByMeeting.get(m.meeting_key) || [])
            .filter((s) => !s.is_cancelled && s.date_start && new Date(s.date_start).getTime() < now)
            .map((s) => {
              const sessionName = getTelemetrySessionName(s);
              if (!sessionName) return null;
              return {
                sessionKey: s.session_key,
                sessionName,
                dateStart: s.date_start,
              };
            })
            .filter(Boolean)
            .sort(
              (a, b) => TELEMETRY_SESSION_ORDER.indexOf(a.sessionName)
                - TELEMETRY_SESSION_ORDER.indexOf(b.sessionName),
            );

          if (!weekendSessions.length) return null;

          const sortDate = Math.max(
            ...weekendSessions.map((s) => new Date(s.dateStart).getTime()),
          );

          return {
            meetingKey: m.meeting_key,
            meetingName: m.meeting_name || m.location || 'Race Weekend',
            location: m.location || null,
            countryName: m.country_name || null,
            round: roundByMeeting.get(m.meeting_key) ?? null,
            sessions: weekendSessions,
            sortDate,
          };
        })
        .filter(Boolean)
        .sort((a, b) => (b.round ?? 0) - (a.round ?? 0));

      res.render('pages/telemetry', {
        title: 'Telemetry Center',
        active: 'telemetry',
        year,
        weekends,
      });
    } catch (error) {
      logger.error(`Telemetry page failed: ${error.message}`);
      next(error);
    }
  },

  
  async getDrivers(req, res) {
    const sessionKey = Number.parseInt(req.query.session_key, 10);
    if (Number.isNaN(sessionKey)) {
      return res.status(400).json({ error: 'Invalid session_key.' });
    }

    try {
      const raw = await openf1Service.getDrivers({ session_key: sessionKey });
      const seen = new Set();
      const drivers = (Array.isArray(raw) ? raw : [])
        .filter((d) => {
          if (d.driver_number == null || seen.has(d.driver_number)) return false;
          seen.add(d.driver_number);
          return true;
        })
        .map((d) => {
          const colour = (d.team_colour || '888888').replace('#', '');
          return {
            driverNumber: d.driver_number,
            fullName: d.full_name || `#${d.driver_number}`,
            nameAcronym: d.name_acronym || null,
            teamName: d.team_name || 'Unknown',
            teamColour: `#${colour}`,
          };
        })
        .sort((a, b) => {
          const team = a.teamName.localeCompare(b.teamName);
          return team !== 0 ? team : a.driverNumber - b.driverNumber;
        });

      res.json({ drivers });
    } catch (error) {
      logger.error(`Telemetry getDrivers failed (session ${req.query.session_key}): ${error.message}`);
      res.status(error.status || 502).json({ error: 'Unable to load drivers. Please try again.' });
    }
  },

  async getTelemetry(req, res) {
    const sessionKey = Number.parseInt(req.query.session_key, 10);
    const driverNumber = Number.parseInt(req.query.driver_number, 10);

    if (Number.isNaN(sessionKey) || Number.isNaN(driverNumber)) {
      return res.status(400).json({ error: 'Invalid session_key or driver_number.' });
    }

    try {
      const rawLaps = await openf1Service.getLaps({
        session_key: sessionKey,
        driver_number: driverNumber,
      });

      const laps = Array.isArray(rawLaps) ? rawLaps : [];
      const validLaps = laps.filter(
        (l) => l.lap_duration != null && l.lap_duration > 0 && !l.is_pit_out_lap,
      );

      if (validLaps.length === 0) {
        return res.status(404).json({ error: 'No valid lap data found for this driver.' });
      }

      validLaps.sort((a, b) => a.lap_duration - b.lap_duration);
      const fastest = validLaps[0];

      if (!fastest.date_start) {
        return res.status(404).json({ error: 'Fastest lap has no timestamp; cannot fetch telemetry.' });
      }

      const windowStart = fastest.date_start;
      // Add 1 second buffer so the final data point of the lap is captured
      const windowEndMs = new Date(fastest.date_start).getTime()
        + fastest.lap_duration * 1000
        + 1000;
      const windowEnd = new Date(windowEndMs).toISOString();

      const rawCarData = await openf1Service.getCarDataForLap({
        session_key: sessionKey,
        driver_number: driverNumber,
        date_gte: windowStart,
        date_lte: windowEnd,
      });

      const carData = Array.isArray(rawCarData) ? rawCarData : [];

      if (carData.length === 0) {
        return res.status(404).json({ error: 'No telemetry samples returned for this lap.' });
      }

      const speed = carData.map((d) => d.speed ?? 0);
      const throttle = carData.map((d) => d.throttle ?? 0);
      const brake = carData.map((d) => d.brake ?? 0);
      const gear = carData.map((d) => d.n_gear ?? 0);

      const topSpeed = Math.max(...speed);
      const maxGear = Math.max(...gear);
      const averageSpeed = Math.round(
        speed.reduce((sum, value) => sum + value, 0) / speed.length,
      );
      const fullThrottleSamples = throttle.filter((t) => t >= 99).length;
      const fullThrottlePct = Math.round((fullThrottleSamples / throttle.length) * 100);
      const brakingZones = countBrakingZones(brake);
      const lapProgress = buildLapProgress(speed.length);

      const sectors = buildSectorBreakdown(fastest);

      res.json({
        fastestLap: {
          lapNumber: fastest.lap_number ?? null,
          lapDuration: fastest.lap_duration,
          lapTimeFormatted: formatLapTime(fastest.lap_duration),
          dateStart: fastest.date_start,
        },
        sectors,
        stats: {
          topSpeed,
          averageSpeed,
          maxGear,
          fullThrottlePct,
          brakingZones,
        },
        telemetry: { speed, throttle, brake, gear, lapProgress },
      });
    } catch (error) {
      logger.error(`Telemetry getTelemetry failed (session ${req.query.session_key}, driver ${req.query.driver_number}): ${error.message}`);
      res.status(error.status || 502).json({ error: 'Unable to load telemetry data. Please try again.' });
    }
  },
};

module.exports = telemetryController;
