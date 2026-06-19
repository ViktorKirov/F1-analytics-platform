'use strict';

const config = require('../config');
const cache = require('./cache');
const { getJson } = require('./httpClient');

/* Cache TTLs */
const TTL = {
  FIVE_MIN: 5 * 60 * 1000,
  FIFTEEN_MIN: 15 * 60 * 1000,
  THIRTY_MIN: 30 * 60 * 1000,
  SIXTY_MIN: 60 * 60 * 1000,
};

/* HTTP helpers */
function buildUrl(resource, params = {}) {
  const url = new URL(`${config.openF1.baseUrl}/${resource}`);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      url.searchParams.append(key, value);
    }
  });
  return url.toString();
}

function buildCacheKey(resource, params = {}) {
  const paramStr = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return `${resource}:${paramStr}`;
}

function getCacheTtl(resource, params = {}) {
  switch (resource) {
    case 'sessions':
      return params.session_key === 'latest' ? TTL.FIVE_MIN : TTL.FIFTEEN_MIN;
    case 'meetings':
      return TTL.FIFTEEN_MIN;
    case 'drivers':
      if (params.session_key === 'latest') return TTL.FIVE_MIN;
      if (params.session_key != null) return TTL.SIXTY_MIN;
      return TTL.FIVE_MIN;
    case 'session_result':
      return TTL.THIRTY_MIN;
    case 'laps':
    case 'starting_grid':
      return TTL.SIXTY_MIN;
    default:
      return null;
  }
}

function fetchResource(resource, params = {}) {
  const ttl = getCacheTtl(resource, params);

  if (ttl != null) {
    const key = buildCacheKey(resource, params);
    const cached = cache.get(key);
    if (cached !== null) return Promise.resolve(cached);

    return getJson(buildUrl(resource, params), { timeout: config.openF1.timeout })
      .then((data) => {
        cache.set(key, data, ttl);
        return data;
      });
  }

  return getJson(buildUrl(resource, params), { timeout: config.openF1.timeout });
}

const DEFAULT_TEAM_COLOUR = '888888';

function upgradeHeadshotResolution(url) {
  if (!url) return null;
  return url.replace('/1col/', '/4col/');
}

function formatWeekendSessionTime(isoDate) {
  if (!isoDate) return null;
  const d = new Date(isoDate);
  const day = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
  return `${day} · ${time}`;
}

function formatCompactWeekendSessionTime(isoDate) {
  if (!isoDate) return null;
  const d = new Date(isoDate);
  const day = d.toLocaleDateString('en-GB', { weekday: 'short' });
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
  return `${day} ${time}`;
}

function buildWeekendSchedule(sessions) {
  if (!Array.isArray(sessions) || !sessions.length) return [];

  const practices = sessions
    .filter((s) => s.isPractice)
    .sort((a, b) => new Date(a.dateStart) - new Date(b.dateStart));

  const rows = practices.slice(0, 3).map((s, idx) => ({
    label: `FP${idx + 1}`,
    timeLabel: formatWeekendSessionTime(s.dateStart),
    compactTimeLabel: formatCompactWeekendSessionTime(s.dateStart),
  }));

  const qualifying = sessions.find((s) => s.isQualifying);
  if (qualifying) {
    rows.push({
      label: 'Qualifying',
      shortLabel: 'Quali',
      timeLabel: formatWeekendSessionTime(qualifying.dateStart),
      compactTimeLabel: formatCompactWeekendSessionTime(qualifying.dateStart),
    });
  }

  const race = sessions.find((s) => s.isRace);
  if (race) {
    rows.push({
      label: 'Race',
      timeLabel: formatWeekendSessionTime(race.dateStart),
      compactTimeLabel: formatCompactWeekendSessionTime(race.dateStart),
    });
  }

  return rows;
}

async function findSessionFastestLap(sessionKey, enrichDriver) {
  if (sessionKey == null) return null;
  try {
    const rawLaps = await fetchResource('laps', { session_key: sessionKey });
    const laps = Array.isArray(rawLaps) ? rawLaps : [];
    let best = null;
    laps.forEach((lap) => {
      if (lap.lap_duration == null || lap.lap_duration <= 0 || lap.is_pit_out_lap) return;
      const t = Number(lap.lap_duration);
      if (Number.isNaN(t)) return;
      if (!best || t < best.lapTimeSeconds) {
        best = { driverNumber: lap.driver_number, lapTimeSeconds: t };
      }
    });
    if (!best) return null;
    return {
      ...enrichDriver(best.driverNumber),
      lapTimeSeconds: best.lapTimeSeconds,
    };
  } catch {
    return null;
  }
}

/* Data helpers */
function normalizeDriver(raw) {
  const colour = (raw.team_colour || DEFAULT_TEAM_COLOUR).replace('#', '');
  return {
    driverNumber: raw.driver_number ?? null,
    fullName: raw.full_name || `${raw.first_name || ''} ${raw.last_name || ''}`.trim(),
    nameAcronym: raw.name_acronym || null,
    teamName: raw.team_name || 'Unknown Team',
    teamColour: `#${colour}`,
    headshotUrl: upgradeHeadshotResolution(raw.headshot_url),
    countryCode: raw.country_code || null,
  };
}

function formatResultStatus(result) {
  if (result.dns) return 'DNS';
  if (result.dsq) return 'DSQ';
  if (result.dnf) return 'DNF';
  if (result.position != null) return `P${result.position}`;
  return null;
}

function normalizeSessionResult(session, result) {
  const status = formatResultStatus(result);
  const location = session.location || session.circuit_short_name || null;
  return {
    sessionKey: session.session_key,
    sessionName: session.session_name || session.session_type || 'Session',
    location: location || 'Unknown',
    grandPrixLabel: location ? `${location} Grand Prix` : (session.country_name ? `${session.country_name} Grand Prix` : 'Grand Prix'),
    countryName: session.country_name || null,
    countryCode: session.country_code || null,
    date: session.date_start || null,
    position: result.position != null ? result.position : null,
    status,
    isPodium: result.position != null && result.position <= 3,
    isRetirement: Boolean(result.dnf || result.dns || result.dsq),
    points: typeof result.points === 'number' ? result.points : null,
    laps: typeof result.number_of_laps === 'number' ? result.number_of_laps : null,
  };
}

function sumRacePointsByDriver(allResults, sessionMeta, excludeMeetingKeys) {
  const pointsByDriver = new Map();
  allResults.forEach((result) => {
    const meta = sessionMeta.get(result.session_key);
    if (!meta || (meta.session_type || '').trim() !== 'Race') return;
    const meetingKey = Number(meta.meeting_key);
    if (excludeMeetingKeys && excludeMeetingKeys.has(meetingKey)) return;
    if (typeof result.points !== 'number') return;
    pointsByDriver.set(
      result.driver_number,
      (pointsByDriver.get(result.driver_number) ?? 0) + result.points,
    );
  });
  return pointsByDriver;
}

function buildPositionMapFromPoints(pointsMap, allKeys = []) {
  const sorted = [...pointsMap.entries()].sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    const aKey = typeof a[0] === 'number' ? a[0] : String(a[0]);
    const bKey = typeof b[0] === 'number' ? b[0] : String(b[0]);
    if (typeof aKey === 'number' && typeof bKey === 'number') return aKey - bKey;
    return String(aKey).localeCompare(String(bKey));
  });
  const positions = new Map();
  sorted.forEach(([key], idx) => positions.set(key, idx + 1));
  const ranked = new Set(sorted.map(([key]) => key));
  const unranked = allKeys.filter((key) => !ranked.has(key)).sort((a, b) => {
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    return String(a).localeCompare(String(b));
  });
  unranked.forEach((key, i) => positions.set(key, sorted.length + 1 + i));
  return positions;
}

function computePositionChange(beforePositions, afterPositions, key) {
  if (!beforePositions || !afterPositions) return null;
  const beforePos = beforePositions.get(key);
  const afterPos = afterPositions.get(key);
  if (beforePos == null || afterPos == null) return null;
  const delta = beforePos - afterPos;
  return delta === 0 ? null : delta;
}

function buildTeamPointsFromDrivers(pointsByDriver, driverInfoMap) {
  const teamPoints = new Map();
  pointsByDriver.forEach((points, driverNumber) => {
    const info = driverInfoMap.get(driverNumber) || {};
    const teamName = info.teamName || 'Unknown';
    teamPoints.set(teamName, (teamPoints.get(teamName) ?? 0) + points);
  });
  return teamPoints;
}

function findLastGrandPrixWithResults(allResults, sessionMeta) {
  let lastMeetingKey = null;
  let lastDate = 0;
  allResults.forEach((result) => {
    const meta = sessionMeta.get(result.session_key);
    if (!meta || (meta.session_type || '').trim() !== 'Race') return;
    if ((meta.session_name || '').trim() === 'Sprint') return;
    if (result.position == null) return;
    const ts = meta.date_start ? new Date(meta.date_start).getTime() : 0;
    if (ts >= lastDate) {
      lastDate = ts;
      lastMeetingKey = Number(meta.meeting_key);
    }
  });
  return lastMeetingKey;
}

function sortPointsEntries(entries) {
  return entries.sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return a[0] - b[0];
  });
}

function normalizeDrivers(rawList = []) {
  const byNumber = new Map();
  rawList.forEach((raw) => {
    const driver = normalizeDriver(raw);
    if (driver.driverNumber != null && !byNumber.has(driver.driverNumber)) {
      byNumber.set(driver.driverNumber, driver);
    }
  });

  return Array.from(byNumber.values()).sort((a, b) => {
    const team = a.teamName.localeCompare(b.teamName);
    return team !== 0 ? team : a.driverNumber - b.driverNumber;
  });
}

function classifySession(s) {
  const type = (s.session_type || '').trim();
  const name = (s.session_name || s.session_type || 'Session').trim();
  return {
    sessionKey: s.session_key,
    sessionName: name,
    sessionType: type,
    dateStart: s.date_start || null,
    isRace: type === 'Race' && name !== 'Sprint',
    isSprint: name === 'Sprint',
    isQualifying: type === 'Qualifying' && name !== 'Sprint Qualifying',
    isSprintQualifying: name === 'Sprint Qualifying',
    isPractice: type === 'Practice',
  };
}

/* Service API */
const openf1Service = {
  
  getSessions(params = {}) {
    return fetchResource('sessions', params);
  },

  
  getMeetings(params = {}) {
    return fetchResource('meetings', params);
  },

  
  getDrivers(params = {}) {
    return fetchResource('drivers', params);
  },

  
  async getCurrentDrivers() {
    const raw = await fetchResource('drivers', { session_key: 'latest' });
    return normalizeDrivers(Array.isArray(raw) ? raw : []);
  },

  
  async getDriverByNumber(driverNumber) {
    const raw = await fetchResource('drivers', {
      driver_number: driverNumber,
      session_key: 'latest',
    });
    const drivers = normalizeDrivers(Array.isArray(raw) ? raw : []);
    return drivers[0] || null;
  },

  
  async getDriverSeasonData(driverNumber) {
    const latest = await fetchResource('sessions', { session_key: 'latest' });
    const latestSession = Array.isArray(latest) && latest[0] ? latest[0] : null;
    const year = latestSession ? latestSession.year : new Date().getFullYear();
    const cutoff = latestSession && latestSession.date_start
      ? new Date(latestSession.date_start).getTime()
      : Date.now();

    const all = await fetchResource('sessions', { year });
    const pastSessions = (Array.isArray(all) ? all : [])
      .filter((s) => !s.is_cancelled && s.date_start && new Date(s.date_start).getTime() <= cutoff)
      .sort((a, b) => new Date(b.date_start) - new Date(a.date_start));

    const sessionMeta = new Map(pastSessions.map((s) => [s.session_key, s]));
    const meetings = [];
    pastSessions.forEach((s) => {
      if (!meetings.includes(s.meeting_key)) meetings.push(s.meeting_key);
    });

    // no driver_number filter — we need every driver's points for standings
    const allResults = [];
    for (const meetingKey of meetings) {
      try {
        const rows = await fetchResource('session_result', { meeting_key: meetingKey });
        if (Array.isArray(rows)) allResults.push(...rows);
      } catch {}
    }

    const pointsByDriver = new Map();
    allResults.forEach((result) => {
      const meta = sessionMeta.get(result.session_key);
      if (!meta || (meta.session_type || '').trim() !== 'Race') return;
      if (typeof result.points !== 'number') return;
      pointsByDriver.set(
        result.driver_number,
        (pointsByDriver.get(result.driver_number) ?? 0) + result.points,
      );
    });

    const sortedDrivers = [...pointsByDriver.entries()].sort((a, b) => b[1] - a[1]);
    const positionIndex = sortedDrivers.findIndex(([num]) => num === driverNumber);
    const standing = pointsByDriver.has(driverNumber)
      ? {
          points: pointsByDriver.get(driverNumber),
          position: positionIndex >= 0 ? positionIndex + 1 : null,
        }
      : null;

    const driverResultMap = new Map(
      allResults
        .filter((r) => r.driver_number === driverNumber)
        .map((r) => [r.session_key, r]),
    );

    const recentSessions = pastSessions
      .filter((s) => {
        if (!driverResultMap.has(s.session_key)) return false;
        if (s.session_type === 'Practice') return false;
        if (s.session_type === 'Qualifying' && s.session_name === 'Sprint Qualifying') return false;
        return true;
      })
      .slice(0, 5)
      .map((s) => normalizeSessionResult(s, driverResultMap.get(s.session_key)))
      .filter((s) => s.status !== null);

    let wins = 0;
    let podiums = 0;
    allResults
      .filter((r) => r.driver_number === driverNumber)
      .forEach((result) => {
        const meta = sessionMeta.get(result.session_key);
        if (!meta || (meta.session_type || '').trim() !== 'Race') return;
        if (result.position === 1) wins += 1;
        if (result.position != null && result.position <= 3) podiums += 1;
      });

    return { recentSessions, standing, wins, podiums };
  },

  
  async getCalendarData(year) {
    const [rawMeetings, rawSessions] = await Promise.all([
      fetchResource('meetings', { year }),
      fetchResource('sessions', { year }),
    ]);

    const meetings = Array.isArray(rawMeetings) ? rawMeetings : [];
    const sessions = Array.isArray(rawSessions) ? rawSessions : [];
    const now = Date.now();

    const sessionsByMeeting = new Map();
    sessions.forEach((s) => {
      const key = s.meeting_key;
      if (!sessionsByMeeting.has(key)) sessionsByMeeting.set(key, []);
      sessionsByMeeting.get(key).push(s);
    });
    sessionsByMeeting.forEach((list) =>
      list.sort((a, b) => new Date(a.date_start) - new Date(b.date_start)),
    );

    // pre-season testing only has Practice sessions, no Race
    const raceMeetingKeys = new Set(
      sessions
        .filter((s) => (s.session_type || '').trim() === 'Race')
        .map((s) => s.meeting_key),
    );

    const normalizedMeetings = meetings
      .filter((m) => m.meeting_key != null && raceMeetingKeys.has(m.meeting_key))
      .sort((a, b) => new Date(a.date_start) - new Date(b.date_start))
      .map((m, idx) => {
        const sess = (sessionsByMeeting.get(m.meeting_key) || []).map(classifySession);

        const timestamps = sess
          .map((s) => s.dateStart)
          .filter(Boolean)
          .map((d) => new Date(d).getTime());
        const minTs = timestamps.length
          ? Math.min(...timestamps)
          : m.date_start ? new Date(m.date_start).getTime() : null;
        const maxTs = timestamps.length ? Math.max(...timestamps) : minTs;

        const raceSession = sess.find((s) => s.isRace);
        const isCompleted = raceSession
          ? Boolean(raceSession.dateStart && new Date(raceSession.dateStart).getTime() < now)
          : maxTs !== null && maxTs < now;

        return {
          meetingKey: m.meeting_key,
          meetingName: m.meeting_name || m.location || `Round ${idx + 1}`,
          location: m.location || null,
          countryName: m.country_name || null,
          circuitShortName: m.circuit_short_name || null,
          dateStart: minTs ? new Date(minTs) : null,
          dateEnd: maxTs ? new Date(maxTs) : null,
          isCompleted,
          isNext: false,
          sessions: sess,
          round: idx + 1,
        };
      });

    const nextIdx = normalizedMeetings.findIndex((m) => !m.isCompleted);
    if (nextIdx >= 0) normalizedMeetings[nextIdx].isNext = true;

    const completedCount = normalizedMeetings.filter((m) => m.isCompleted).length;
    const nextMeeting = nextIdx >= 0 ? normalizedMeetings[nextIdx] : null;

    return {
      meetings: normalizedMeetings,
      summary: {
        total: normalizedMeetings.length,
        completed: completedCount,
        remaining: normalizedMeetings.length - completedCount,
        nextRace: nextMeeting
          ? {
              meetingName: nextMeeting.meetingName,
              location: nextMeeting.location,
              countryName: nextMeeting.countryName,
              round: nextMeeting.round,
              dateStart: nextMeeting.dateStart,
              dateEnd: nextMeeting.dateEnd,
            }
          : null,
      },
    };
  },

  
  async getRaceWeekendData(meetingKey) {
    const [rawMeetings, rawSessions] = await Promise.all([
      fetchResource('meetings', { meeting_key: meetingKey }),
      fetchResource('sessions', { meeting_key: meetingKey }),
    ]);

    const meeting = Array.isArray(rawMeetings) && rawMeetings.length > 0
      ? rawMeetings[0]
      : null;
    if (!meeting) return null;

    const sessions = (Array.isArray(rawSessions) ? rawSessions : [])
      .sort((a, b) => new Date(a.date_start) - new Date(b.date_start));

    return { meeting, sessions };
  },

  
  async getSessionResults(sessionKey) {
    const [rawResults, rawDrivers] = await Promise.all([
      fetchResource('session_result', { session_key: sessionKey }),
      fetchResource('drivers', { session_key: sessionKey }),
    ]);

    const results = Array.isArray(rawResults) ? rawResults : [];
    const drivers = Array.isArray(rawDrivers) ? rawDrivers : [];

    const driverMap = new Map(drivers.map((d) => [d.driver_number, normalizeDriver(d)]));

    return results
      .map((r) => {
        const driver = driverMap.get(r.driver_number) || {};
        const isDns = Boolean(r.dns);
        const isDsq = Boolean(r.dsq);
        const isDnf = Boolean(r.dnf);
        const status = isDns ? 'DNS' : isDsq ? 'DSQ' : isDnf ? 'DNF'
          : r.position != null ? `P${r.position}` : '—';

        let duration = null;
        if (r.duration != null) {
          if (Array.isArray(r.duration)) {
            // OpenF1 returns [Q1, Q2, Q3] — take the last non-null
            for (let i = r.duration.length - 1; i >= 0; i--) {
              if (r.duration[i] != null) {
                duration = Number(r.duration[i]);
                break;
              }
            }
          } else {
            duration = Number(r.duration);
          }
        }

        return {
          position: r.position ?? null,
          driverNumber: r.driver_number ?? null,
          fullName: driver.fullName || `#${r.driver_number}`,
          nameAcronym: driver.nameAcronym || null,
          teamName: driver.teamName || null,
          teamColour: driver.teamColour || null,
          points: typeof r.points === 'number' ? r.points : null,
          laps: typeof r.number_of_laps === 'number' ? r.number_of_laps : null,
          fastestLap: r.fastest_lap != null ? Number(r.fastest_lap) : null,
          duration,
          gapToLeader: r.gap_to_leader != null ? Number(r.gap_to_leader) : null,
          dnf: isDnf,
          dns: isDns,
          dsq: isDsq,
          status,
        };
      })
      .sort((a, b) => {
        if (a.position != null && b.position != null) return a.position - b.position;
        if (a.position != null) return -1;
        if (b.position != null) return 1;
        return (a.driverNumber || 0) - (b.driverNumber || 0);
      });
  },

  
  async getStandingsData() {
    const latest = await fetchResource('sessions', { session_key: 'latest' });
    const latestSession = Array.isArray(latest) && latest[0] ? latest[0] : null;
    const year = latestSession ? latestSession.year : new Date().getFullYear();
    const cutoff = latestSession && latestSession.date_start
      ? new Date(latestSession.date_start).getTime()
      : Date.now();

    const all = await fetchResource('sessions', { year });
    const pastSessions = (Array.isArray(all) ? all : [])
      .filter((s) => !s.is_cancelled && s.date_start && new Date(s.date_start).getTime() <= cutoff);

    const sessionMeta = new Map((Array.isArray(all) ? all : []).map((s) => [s.session_key, s]));

    const meetingKeys = [];
    pastSessions.forEach((s) => {
      if (!meetingKeys.includes(s.meeting_key)) meetingKeys.push(s.meeting_key);
    });

    const allResults = [];
    for (const meetingKey of meetingKeys) {
      try {
        const rows = await fetchResource('session_result', { meeting_key: meetingKey });
        if (Array.isArray(rows)) allResults.push(...rows);
      } catch {}
    }

    const rawDrivers = await fetchResource('drivers', { session_key: 'latest' });
    const driverInfoMap = new Map();
    (Array.isArray(rawDrivers) ? rawDrivers : []).forEach((d) => {
      const nd = normalizeDriver(d);
      if (nd.driverNumber != null && !driverInfoMap.has(nd.driverNumber)) {
        driverInfoMap.set(nd.driverNumber, nd);
      }
    });

    const pointsByDriver = sumRacePointsByDriver(allResults, sessionMeta, null);
    const allDriverNumbers = [
      ...new Set([
        ...driverInfoMap.keys(),
        ...pointsByDriver.keys(),
      ]),
    ];

    const lastGpMeetingKey = findLastGrandPrixWithResults(allResults, sessionMeta);
    const beforePointsByDriver = lastGpMeetingKey
      ? sumRacePointsByDriver(allResults, sessionMeta, new Set([lastGpMeetingKey]))
      : null;
    const currentDriverPositions = buildPositionMapFromPoints(pointsByDriver, allDriverNumbers);
    const beforeDriverPositions = beforePointsByDriver
      ? buildPositionMapFromPoints(beforePointsByDriver, allDriverNumbers)
      : null;

    const driverStandings = sortPointsEntries([...pointsByDriver.entries()])
      .map(([driverNumber, points], idx) => {
        const info = driverInfoMap.get(driverNumber) || {};
        const position = idx + 1;
        const positionChange = computePositionChange(
          beforeDriverPositions,
          currentDriverPositions,
          driverNumber,
        );
        return {
          position,
          driverNumber,
          fullName: info.fullName || `#${driverNumber}`,
          nameAcronym: info.nameAcronym || null,
          teamName: info.teamName || 'Unknown',
          teamColour: info.teamColour || `#${DEFAULT_TEAM_COLOUR}`,
          headshotUrl: info.headshotUrl || null,
          points,
          positionChange,
        };
      });

    const teamPointsMap = buildTeamPointsFromDrivers(pointsByDriver, driverInfoMap);
    const teamColourMap = new Map();
    driverStandings.forEach((d) => {
      if (!teamColourMap.has(d.teamName)) teamColourMap.set(d.teamName, d.teamColour);
    });
    const allTeamNames = [...teamPointsMap.keys()];

    const beforeTeamPoints = beforePointsByDriver
      ? buildTeamPointsFromDrivers(beforePointsByDriver, driverInfoMap)
      : null;
    const currentTeamPositions = buildPositionMapFromPoints(teamPointsMap, allTeamNames);
    const beforeTeamPositions = beforeTeamPoints
      ? buildPositionMapFromPoints(beforeTeamPoints, allTeamNames)
      : null;

    const teamStandings = sortPointsEntries([...teamPointsMap.entries()])
      .map(([teamName, points], idx) => {
        const position = idx + 1;
        const positionChange = computePositionChange(
          beforeTeamPositions,
          currentTeamPositions,
          teamName,
        );
        return {
          position,
          teamName,
          teamColour: teamColourMap.get(teamName) || `#${DEFAULT_TEAM_COLOUR}`,
          points,
          positionChange,
        };
      });

    return { driverStandings, teamStandings, year };
  },

  
  async getDashboardData() {
    const latest = await fetchResource('sessions', { session_key: 'latest' });
    const latestSession = Array.isArray(latest) && latest[0] ? latest[0] : null;
    const year = latestSession ? latestSession.year : new Date().getFullYear();
    const now = Date.now();
    const cutoff = latestSession && latestSession.date_start
      ? new Date(latestSession.date_start).getTime()
      : now;

    const [rawMeetings, rawSessions, rawDrivers] = await Promise.all([
      fetchResource('meetings', { year }),
      fetchResource('sessions', { year }),
      fetchResource('drivers', { session_key: 'latest' }),
    ]);

    const meetings = Array.isArray(rawMeetings) ? rawMeetings : [];
    const sessions = Array.isArray(rawSessions) ? rawSessions : [];

    const driverInfoMap = new Map();
    (Array.isArray(rawDrivers) ? rawDrivers : []).forEach((d) => {
      const nd = normalizeDriver(d);
      if (nd.driverNumber != null && !driverInfoMap.has(nd.driverNumber)) {
        driverInfoMap.set(nd.driverNumber, nd);
      }
    });

    function enrichDriver(driverNumber) {
      const info = driverInfoMap.get(driverNumber) || {};
      return {
        driverNumber,
        fullName: info.fullName || `#${driverNumber}`,
        nameAcronym: info.nameAcronym || null,
        teamName: info.teamName || null,
        teamColour: info.teamColour || `#${DEFAULT_TEAM_COLOUR}`,
      };
    }

    const sessionsByMeeting = new Map();
    sessions.forEach((s) => {
      const key = s.meeting_key;
      if (!sessionsByMeeting.has(key)) sessionsByMeeting.set(key, []);
      sessionsByMeeting.get(key).push(s);
    });
    sessionsByMeeting.forEach((list) =>
      list.sort((a, b) => new Date(a.date_start) - new Date(b.date_start)),
    );

    const raceMeetingKeys = new Set(
      sessions
        .filter((s) => (s.session_type || '').trim() === 'Race')
        .map((s) => s.meeting_key),
    );

    const normalizedMeetings = meetings
      .filter((m) => m.meeting_key != null && raceMeetingKeys.has(m.meeting_key))
      .sort((a, b) => new Date(a.date_start) - new Date(b.date_start))
      .map((m, idx) => {
        const sess = (sessionsByMeeting.get(m.meeting_key) || []).map(classifySession);
        const timestamps = sess
          .map((s) => s.dateStart)
          .filter(Boolean)
          .map((d) => new Date(d).getTime());
        const minTs = timestamps.length
          ? Math.min(...timestamps)
          : m.date_start ? new Date(m.date_start).getTime() : null;
        const maxTs = timestamps.length ? Math.max(...timestamps) : minTs;
        const raceSession = sess.find((s) => s.isRace);
        const isCompleted = raceSession
          ? Boolean(raceSession.dateStart && new Date(raceSession.dateStart).getTime() < now)
          : maxTs !== null && maxTs < now;

        return {
          meetingKey: m.meeting_key,
          meetingName: m.meeting_name || m.location || `Round ${idx + 1}`,
          location: m.location || null,
          countryName: m.country_name || null,
          circuitShortName: m.circuit_short_name || null,
          dateStart: minTs ? new Date(minTs) : null,
          dateEnd: maxTs ? new Date(maxTs) : null,
          isCompleted,
          isNext: false,
          sessions: sess,
          round: idx + 1,
        };
      });

    const nextIdx = normalizedMeetings.findIndex((m) => !m.isCompleted);
    if (nextIdx >= 0) normalizedMeetings[nextIdx].isNext = true;

    const nextMeeting = nextIdx >= 0 ? normalizedMeetings[nextIdx] : null;

    const nextRace = nextMeeting
      ? (() => {
          const raceSession = nextMeeting.sessions.find((s) => s.isRace);
          const raceStart = raceSession?.dateStart || null;
          return {
            meetingKey: nextMeeting.meetingKey,
            meetingName: nextMeeting.meetingName,
            location: nextMeeting.location,
            countryName: nextMeeting.countryName,
            circuitShortName: nextMeeting.circuitShortName,
            round: nextMeeting.round,
            dateStart: nextMeeting.dateStart,
            dateEnd: nextMeeting.dateEnd,
            countdownTarget: raceStart
              ? new Date(raceStart).toISOString()
              : (nextMeeting.dateStart ? nextMeeting.dateStart.toISOString() : null),
            raceStartLabel: raceStart ? formatCompactWeekendSessionTime(raceStart) : null,
            weekendSchedule: buildWeekendSchedule(nextMeeting.sessions),
          };
        })()
      : null;

    const pastSessions = sessions
      .filter((s) => !s.is_cancelled && s.date_start && new Date(s.date_start).getTime() <= cutoff);

    const sessionMeta = new Map(pastSessions.map((s) => [s.session_key, s]));

    const meetingKeys = [];
    pastSessions.forEach((s) => {
      if (!meetingKeys.includes(s.meeting_key)) meetingKeys.push(s.meeting_key);
    });

    const allResults = [];
    for (const meetingKey of meetingKeys) {
      try {
        const rows = await fetchResource('session_result', { meeting_key: meetingKey });
        if (Array.isArray(rows)) allResults.push(...rows);
      } catch {}
    }

    const pointsByDriver = sumRacePointsByDriver(allResults, sessionMeta, null);

    const driverStandings = [...pointsByDriver.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([driverNumber, points], idx) => {
        const info = driverInfoMap.get(driverNumber) || {};
        return {
          position: idx + 1,
          driverNumber,
          fullName: info.fullName || `#${driverNumber}`,
          nameAcronym: info.nameAcronym || null,
          teamName: info.teamName || 'Unknown',
          teamColour: info.teamColour || `#${DEFAULT_TEAM_COLOUR}`,
          headshotUrl: info.headshotUrl || null,
          points,
        };
      });

    const teamPointsMap = new Map();
    const teamColourMap = new Map();
    driverStandings.forEach((d) => {
      teamPointsMap.set(d.teamName, (teamPointsMap.get(d.teamName) ?? 0) + d.points);
      if (!teamColourMap.has(d.teamName)) teamColourMap.set(d.teamName, d.teamColour);
    });

    const teamStandings = [...teamPointsMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([teamName, points], idx) => ({
        position: idx + 1,
        teamName,
        teamColour: teamColourMap.get(teamName) || `#${DEFAULT_TEAM_COLOUR}`,
        points,
      }));

    const completedMeetings = normalizedMeetings.filter((m) => m.isCompleted);
    const lastMeeting = completedMeetings.length
      ? completedMeetings[completedMeetings.length - 1]
      : null;

    let lastRace = null;
    if (lastMeeting) {
      const raceSession = lastMeeting.sessions.find((s) => s.isRace);
      const qualSession = lastMeeting.sessions.find((s) => s.isQualifying);

      const raceRows = raceSession
        ? allResults.filter((r) => r.session_key === raceSession.sessionKey)
        : [];
      const qualRows = qualSession
        ? allResults.filter((r) => r.session_key === qualSession.sessionKey)
        : [];

      const winnerRow = raceRows.find((r) => r.position === 1 && !r.dns && !r.dsq);
      const p2Row = raceRows.find((r) => r.position === 2 && !r.dns && !r.dsq);
      const p3Row = raceRows.find((r) => r.position === 3 && !r.dns && !r.dsq);
      const poleRow = qualRows.find((r) => r.position === 1 && !r.dns && !r.dsq);

      let fastestLap = null;
      if (raceSession) {
        fastestLap = await findSessionFastestLap(raceSession.sessionKey, enrichDriver);
      }

      function enrichDriverWithRacePoints(row) {
        const driver = enrichDriver(row.driver_number);
        return {
          ...driver,
          racePoints: typeof row.points === 'number' ? row.points : null,
        };
      }

      lastRace = {
        meetingKey: lastMeeting.meetingKey,
        meetingName: lastMeeting.meetingName,
        location: lastMeeting.location,
        countryName: lastMeeting.countryName,
        circuitShortName: lastMeeting.circuitShortName,
        round: lastMeeting.round,
        winner: winnerRow ? enrichDriverWithRacePoints(winnerRow) : null,
        p2: p2Row ? enrichDriverWithRacePoints(p2Row) : null,
        p3: p3Row ? enrichDriverWithRacePoints(p3Row) : null,
        poleSitter: poleRow ? enrichDriver(poleRow.driver_number) : null,
        fastestLap,
        raceLaps: winnerRow?.number_of_laps ?? null,
        winningMarginSeconds: (p2Row?.gap_to_leader != null)
          ? Number(p2Row.gap_to_leader)
          : null,
      };
    }

    return {
      year,
      nextRace,
      completedRaces: completedMeetings.length,
      totalRaces: normalizedMeetings.length,
      driverStandings,
      teamStandings,
      lastRace,
    };
  },

  
  getCarData(params = {}) {
    return fetchResource('car_data', params);
  },

  
  getLaps(params = {}) {
    return fetchResource('laps', params);
  },

  
  getCarDataForLap(params = {}) {
    const { date_gte, date_lte, ...rest } = params;
    const base = buildUrl('car_data', rest);
    let url = base;
    if (date_gte) url += `&date%3E%3D${encodeURIComponent(date_gte)}`;
    if (date_lte) url += `&date%3C%3D${encodeURIComponent(date_lte)}`;
    return getJson(url, { timeout: config.openF1.timeout });
  },

  
  async getSeasonComparisonData(d1Number, d2Number, year) {
    const latest = await fetchResource('sessions', { session_key: 'latest' });
    const latestSession = Array.isArray(latest) && latest[0] ? latest[0] : null;
    const seasonYear = year || (latestSession ? latestSession.year : new Date().getFullYear());
    const cutoff = latestSession && latestSession.date_start
      ? new Date(latestSession.date_start).getTime()
      : Date.now();

    const all = await fetchResource('sessions', { year: seasonYear });
    const pastSessions = (Array.isArray(all) ? all : [])
      .filter((s) => !s.is_cancelled && s.date_start && new Date(s.date_start).getTime() <= cutoff)
      .sort((a, b) => new Date(a.date_start) - new Date(b.date_start));

    const raceSessions = pastSessions.filter((s) => (s.session_type || '').trim() === 'Race');

    const sessionMeta = new Map(pastSessions.map((s) => [s.session_key, s]));

    const meetingKeys = [];
    pastSessions.forEach((s) => {
      if (!meetingKeys.includes(s.meeting_key)) meetingKeys.push(s.meeting_key);
    });

    const allResults = [];
    for (const meetingKey of meetingKeys) {
      try {
        const rows = await fetchResource('session_result', { meeting_key: meetingKey });
        if (Array.isArray(rows)) allResults.push(...rows);
      } catch {}
    }

    const rawDrivers = await fetchResource('drivers', { session_key: 'latest' });
    const driverInfoMap = new Map();
    (Array.isArray(rawDrivers) ? rawDrivers : []).forEach((d) => {
      const nd = normalizeDriver(d);
      if (nd.driverNumber != null && !driverInfoMap.has(nd.driverNumber)) {
        driverInfoMap.set(nd.driverNumber, nd);
      }
    });

    const pointsByDriver = new Map();
    allResults.forEach((result) => {
      const meta = sessionMeta.get(result.session_key);
      if (!meta || (meta.session_type || '').trim() !== 'Race') return;
      if (typeof result.points !== 'number') return;
      pointsByDriver.set(
        result.driver_number,
        (pointsByDriver.get(result.driver_number) ?? 0) + result.points,
      );
    });

    function standingFor(driverNumber) {
      const sorted = [...pointsByDriver.entries()].sort((a, b) => b[1] - a[1]);
      const idx = sorted.findIndex(([num]) => num === driverNumber);
      if (idx < 0) return { position: null, points: 0 };
      return { position: idx + 1, points: sorted[idx][1] };
    }

    function normalizeCompareResult(raw) {
      if (!raw) return null;
      return {
        position: raw.position ?? null,
        points: typeof raw.points === 'number' ? raw.points : 0,
        dnf: Boolean(raw.dnf),
        dns: Boolean(raw.dns),
        dsq: Boolean(raw.dsq),
        fastestLap: raw.fastest_lap != null ? Number(raw.fastest_lap) : null,
        status: formatResultStatus(raw) || '—',
      };
    }

    const resultBySessionDriver = new Map();
    allResults.forEach((r) => {
      resultBySessionDriver.set(`${r.session_key}:${r.driver_number}`, r);
    });

    const meetingRound = new Map();
    const raceMeetingKeys = [...new Set(raceSessions.map((s) => s.meeting_key))];
    raceMeetingKeys.forEach((key, idx) => meetingRound.set(key, idx + 1));

    const races = raceSessions.map((session) => {
      const d1Raw = resultBySessionDriver.get(`${session.session_key}:${d1Number}`);
      const d2Raw = resultBySessionDriver.get(`${session.session_key}:${d2Number}`);
      return {
        round: meetingRound.get(session.meeting_key) ?? null,
        meetingName: session.meeting_name || session.location || 'Race',
        sessionName: session.session_name || session.session_type || 'Race',
        sessionKey: session.session_key,
        meetingKey: session.meeting_key,
        circuitShortName: session.circuit_short_name || null,
        d1: normalizeCompareResult(d1Raw),
        d2: normalizeCompareResult(d2Raw),
      };
    });

    function computeStats(driverNumber) {
      const info = driverInfoMap.get(driverNumber) || {};
      const standing = standingFor(driverNumber);
      let wins = 0;
      let podiums = 0;
      let pointsFinishes = 0;
      let timesAhead = 0;

      races.forEach((race) => {
        const mine = driverNumber === d1Number ? race.d1 : race.d2;
        const theirs = driverNumber === d1Number ? race.d2 : race.d1;
        if (!mine || mine.dns || mine.dsq) return;
        if (mine.position === 1) wins += 1;
        if (mine.position != null && mine.position <= 3) podiums += 1;
        if (mine.position != null && mine.position <= 10) pointsFinishes += 1;

        if (mine.position != null && theirs && theirs.position != null
          && !theirs.dns && !theirs.dsq && mine.position < theirs.position) {
          timesAhead += 1;
        }
      });

      return {
        driverNumber,
        fullName: info.fullName || `#${driverNumber}`,
        nameAcronym: info.nameAcronym || null,
        teamName: info.teamName || 'Unknown',
        teamColour: info.teamColour || `#${DEFAULT_TEAM_COLOUR}`,
        headshotUrl: info.headshotUrl || null,
        countryCode: info.countryCode || null,
        position: standing.position,
        points: standing.points,
        wins,
        podiums,
        pointsFinishes,
        timesAhead,
      };
    }

    return {
      year: seasonYear,
      d1: computeStats(d1Number),
      d2: computeStats(d2Number),
      races,
    };
  },

  
  async getBestLapTime(sessionKey, driverNumber) {
    try {
      const rawLaps = await fetchResource('laps', {
        session_key: sessionKey,
        driver_number: driverNumber,
      });
      const laps = Array.isArray(rawLaps) ? rawLaps : [];
      const valid = laps.filter(
        (l) => l.lap_duration != null && l.lap_duration > 0 && !l.is_pit_out_lap,
      );
      if (!valid.length) return null;
      valid.sort((a, b) => a.lap_duration - b.lap_duration);
      return Number(valid[0].lap_duration);
    } catch {
      return null;
    }
  },

  
  async getCompareSessionData(sessionKey, d1Number, d2Number) {
    const [rawResults, rawDrivers, rawSessions] = await Promise.all([
      fetchResource('session_result', { session_key: sessionKey }),
      fetchResource('drivers', { session_key: sessionKey }),
      fetchResource('sessions', { session_key: sessionKey }),
    ]);

    const session = Array.isArray(rawSessions) && rawSessions[0] ? rawSessions[0] : null;
    const sessionType = (session?.session_type || '').trim();
    const sessionName = (session?.session_name || session?.session_type || 'Session').trim();
    const meetingName = session?.meeting_name || session?.location || 'Race Weekend';
    const meetingKey = session?.meeting_key ?? null;

    const isRace = sessionType === 'Race' && sessionName !== 'Sprint';
    const isSprint = sessionName === 'Sprint';
    const isQualifying = sessionType === 'Qualifying' && sessionName !== 'Sprint Qualifying';
    const isSprintQualifying = sessionName === 'Sprint Qualifying';
    const isRaceSession = isRace || isSprint;

    const driverMap = new Map(
      (Array.isArray(rawDrivers) ? rawDrivers : []).map((d) => [d.driver_number, normalizeDriver(d)]),
    );

    const gridByDriver = new Map();
    const bestLapByDriver = new Map();

    if (isRaceSession && meetingKey != null) {
      const meetingSessions = await fetchResource('sessions', { meeting_key: meetingKey });
      const sessionsList = Array.isArray(meetingSessions) ? meetingSessions : [];

      let gridSessionKey = null;
      if (isSprint) {
        const sq = sessionsList.find((s) => s.session_name === 'Sprint Qualifying');
        gridSessionKey = sq?.session_key ?? null;
      } else {
        const q = sessionsList.find(
          (s) => (s.session_type || '').trim() === 'Qualifying'
            && s.session_name !== 'Sprint Qualifying',
        );
        gridSessionKey = q?.session_key ?? null;
      }

      if (gridSessionKey != null) {
        try {
          const rawGrid = await fetchResource('starting_grid', { session_key: gridSessionKey });
          (Array.isArray(rawGrid) ? rawGrid : []).forEach((row) => {
            if (row.driver_number != null && row.position != null) {
              gridByDriver.set(row.driver_number, row.position);
            }
          });
        } catch {}
      }

      const [best1, best2] = await Promise.all([
        this.getBestLapTime(sessionKey, d1Number),
        this.getBestLapTime(sessionKey, d2Number),
      ]);
      bestLapByDriver.set(d1Number, best1);
      bestLapByDriver.set(d2Number, best2);
    }

    function parseQualifyingTimes(duration) {
      if (!Array.isArray(duration)) return { q1: null, q2: null, q3: null };
      return {
        q1: duration[0] != null ? Number(duration[0]) : null,
        q2: duration[1] != null ? Number(duration[1]) : null,
        q3: duration[2] != null ? Number(duration[2]) : null,
      };
    }

    function parseGapToLeader(value) {
      if (value == null) return null;
      if (typeof value === 'string') return value;
      const num = Number(value);
      return Number.isNaN(num) ? null : num;
    }

    function buildRow(raw) {
      if (!raw) return null;
      const driver = driverMap.get(raw.driver_number) || {};
      const isDns = Boolean(raw.dns);
      const isDsq = Boolean(raw.dsq);
      const isDnf = Boolean(raw.dnf);
      const status = isDns ? 'DNS' : isDsq ? 'DSQ' : isDnf ? 'DNF'
        : raw.position != null ? `P${raw.position}` : '—';

      let duration = null;
      let q1 = null;
      let q2 = null;
      let q3 = null;

      if (raw.duration != null) {
        if (Array.isArray(raw.duration)) {
          const qt = parseQualifyingTimes(raw.duration);
          q1 = qt.q1;
          q2 = qt.q2;
          q3 = qt.q3;
          for (let i = raw.duration.length - 1; i >= 0; i -= 1) {
            if (raw.duration[i] != null) {
              duration = Number(raw.duration[i]);
              break;
            }
          }
        } else {
          duration = Number(raw.duration);
        }
      }

      const driverNumber = raw.driver_number ?? null;
      const gridPosition = gridByDriver.get(driverNumber) ?? null;
      const finishPosition = raw.position ?? null;
      let positionChange = null;
      if (gridPosition != null && finishPosition != null && !isDns && !isDsq) {
        positionChange = gridPosition - finishPosition;
      }

      let bestLap = null;
      if (isRaceSession) {
        bestLap = bestLapByDriver.get(driverNumber) ?? null;
      } else if (isQualifying || isSprintQualifying) {
        bestLap = duration;
      } else {
        bestLap = duration;
      }

      return {
        position: finishPosition,
        gridPosition,
        positionChange,
        driverNumber,
        fullName: driver.fullName || `#${raw.driver_number}`,
        nameAcronym: driver.nameAcronym || null,
        teamName: driver.teamName || null,
        teamColour: driver.teamColour || `#${DEFAULT_TEAM_COLOUR}`,
        headshotUrl: driver.headshotUrl || null,
        points: typeof raw.points === 'number' ? raw.points : null,
        laps: typeof raw.number_of_laps === 'number' ? raw.number_of_laps : null,
        bestLap,
        duration,
        q1,
        q2,
        q3,
        gapToLeader: parseGapToLeader(raw.gap_to_leader),
        dnf: isDnf,
        dns: isDns,
        dsq: isDsq,
        status,
        gridStatus: gridPosition != null ? `P${gridPosition}` : null,
      };
    }

    const results = Array.isArray(rawResults) ? rawResults : [];
    const d1Raw = results.find((r) => r.driver_number === d1Number);
    const d2Raw = results.find((r) => r.driver_number === d2Number);

    return {
      sessionName,
      sessionType,
      meetingName,
      isRace,
      isSprint,
      isQualifying,
      isSprintQualifying,
      d1: buildRow(d1Raw),
      d2: buildRow(d2Raw),
    };
  },

  
  raw(resource, params = {}) {
    return fetchResource(resource, params);
  },
};

module.exports = openf1Service;
