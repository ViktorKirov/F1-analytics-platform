
(function () {
  'use strict';

  const seed = window.F1_COMPARE || {};
  const drivers = Array.isArray(seed.drivers) ? seed.drivers : [];
  const meetings = Array.isArray(seed.meetings) ? seed.meetings : [];

  const driverMap = new Map(drivers.map((d) => [String(d.driverNumber), d]));

  const driver1Select = document.getElementById('driver1Select');
  const driver2Select = document.getElementById('driver2Select');
  const driver1Preview = document.getElementById('driver1Preview');
  const driver2Preview = document.getElementById('driver2Preview');
  const swapBtn = document.getElementById('swapDriversBtn');

  const stateEmpty = document.getElementById('compareEmpty');
  const stateLoading = document.getElementById('compareLoading');
  const stateError = document.getElementById('compareError');
  const stateErrorMsg = document.getElementById('compareErrorMsg');
  const retryBtn = document.getElementById('compareRetry');
  const resultsSection = document.getElementById('compareResults');

  const h2hBanner = document.getElementById('h2hBanner');
  const seasonStatsBody = document.getElementById('seasonStatsBody');
  const seasonCol1 = document.getElementById('seasonCol1');
  const seasonCol2 = document.getElementById('seasonCol2');
  const positionsCanvas = document.getElementById('positionsChart');
  const pointsCanvas = document.getElementById('pointsChart');

  const meetingSelect = document.getElementById('meetingSelect');
  const compareSessionSection = document.getElementById('compareSessionSection');
  const compareSessionSelect = document.getElementById('compareSessionSelect');
  const weekendPrompt = document.getElementById('weekendPrompt');
  const weekendLoading = document.getElementById('weekendLoading');
  const weekendError = document.getElementById('weekendError');
  const weekendErrorMsg = document.getElementById('weekendErrorMsg');
  const weekendResults = document.getElementById('weekendResults');
  const weekendContext = document.getElementById('weekendContext');
  const weekendCol1 = document.getElementById('weekendCol1');
  const weekendCol2 = document.getElementById('weekendCol2');
  const weekendTableBody = document.getElementById('weekendTableBody');

  const telemetryPrompt = document.getElementById('telemetryPrompt');
  const telemetryLoading = document.getElementById('telemetryLoading');
  const telemetryError = document.getElementById('telemetryError');
  const telemetryErrorMsg = document.getElementById('telemetryErrorMsg');
  const telemetryRetry = document.getElementById('telemetryRetry');
  const telemetryMeetingSelect = document.getElementById('telemetryMeetingSelect');
  const telemetrySessionSection = document.getElementById('telemetrySessionSection');
  const telemetrySessionSelect = document.getElementById('telemetrySessionSelect');
  const telemetryResults = document.getElementById('telemetryResults');
  const telemetryContext = document.getElementById('telemetryContext');
  const compareSpeedSub = document.getElementById('compareSpeedSub');
  const compareSpeedCanvas = document.getElementById('compareSpeedChart');
  const compareTbCanvas = document.getElementById('compareThrottleBrakeChart');
  const lapSummaryCol1 = document.getElementById('lapSummaryCol1');
  const lapSummaryCol2 = document.getElementById('lapSummaryCol2');
  const lapSummaryBody = document.getElementById('lapSummaryBody');

  const tabs = document.querySelectorAll('.f1-standings-tab');
  const panels = document.querySelectorAll('.f1-compare-panel');

  let positionsChart = null;
  let pointsChart = null;
  let compareSpeedChart = null;
  let compareTbChart = null;
  let seasonData = null;
  let selectedD1 = null;
  let selectedD2 = null;
  let loadedTelemetryKey = null;
  let syncingSelectors = false;

  const seasonCache = new Map();
  const raceCache = new Map();
  const telemetryCache = new Map();

  const TELEMETRY_RESAMPLE_POINTS = 101;

  const compareBrakeZonePlugin = {
    id: 'compareBrakeZones',
    beforeDatasetsDraw(chart) {
      const zones = chart.config.options.plugins?.compareBrakeZones?.zones;
      if (!Array.isArray(zones)) return;

      const { ctx, chartArea, scales } = chart;
      const { top, bottom } = chartArea;
      const height = bottom - top;

      ctx.save();
      zones.forEach(({ brakeData, color }) => {
        if (!Array.isArray(brakeData)) return;
        brakeData.forEach((value, i) => {
          if (value <= 0) return;
          const x = scales.x.getPixelForValue(i);
          const nextX = i < brakeData.length - 1
            ? scales.x.getPixelForValue(i + 1)
            : x + 3;
          ctx.fillStyle = color;
          ctx.fillRect(x, top, Math.max(nextX - x, 2), height);
        });
      });
      ctx.restore();
    },
  };

  const TEAMMATE_ACCENT = '#ffb800';

  function normalizeColour(colour) {
    return (colour || '').toLowerCase().replace('#', '').trim();
  }

  function isSameTeam(d1, d2) {
    if (!d1 || !d2) return false;
    if (d1.teamName && d2.teamName && d1.teamName === d2.teamName) return true;
    const c1 = normalizeColour(d1.teamColour);
    const c2 = normalizeColour(d2.teamColour);
    return Boolean(c1 && c2 && c1 === c2);
  }

  function chartDriverStyle(driver, driverIndex, sameTeam) {
    const teamColour = driver.teamColour || '#888888';
    if (!sameTeam) {
      return {
        borderColor: teamColour,
        backgroundColor: `${teamColour}22`,
        borderDash: [],
        pointStyle: 'circle',
        pointBorderWidth: 0,
      };
    }
    if (driverIndex === 0) {
      return {
        borderColor: teamColour,
        backgroundColor: `${teamColour}22`,
        borderDash: [],
        pointStyle: 'circle',
        pointBorderWidth: 0,
      };
    }
    return {
      borderColor: TEAMMATE_ACCENT,
      backgroundColor: 'rgba(255, 184, 0, 0.12)',
      borderDash: [7, 5],
      pointStyle: 'triangle',
      pointBorderWidth: 1,
      pointBorderColor: TEAMMATE_ACCENT,
    };
  }

  function setSameTeamMode(active) {
    if (resultsSection) {
      resultsSection.classList.toggle('f1-compare--same-team', active);
    }
  }

  function formatColumnHeader(driver, driverIndex, sameTeam) {
    const label = driver.nameAcronym || driver.fullName;
    if (!sameTeam) return label;
    return `${label} · #${driver.driverNumber}`;
  }

  const CHART_DEFAULTS = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 400 },
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: {
        labels: {
          color: '#9a9aae',
          font: { family: "'Titillium Web', sans-serif", size: 12 },
          boxWidth: 14,
          padding: 16,
        },
      },
      tooltip: {
        mode: 'index',
        intersect: false,
        backgroundColor: '#1b1b26',
        borderColor: '#2c2c3a',
        borderWidth: 1,
        titleColor: '#f3f3f5',
        bodyColor: '#9a9aae',
        titleFont: { family: "'Titillium Web', sans-serif", weight: 'bold' },
        bodyFont: { family: "'Inter', sans-serif" },
        padding: 10,
      },
    },
    scales: {
      x: {
        ticks: {
          color: '#9a9aae',
          font: { family: "'Titillium Web', sans-serif", size: 11 },
          maxRotation: 45,
          minRotation: 0,
          autoSkip: true,
          maxTicksLimit: 12,
        },
        grid: { color: 'rgba(44, 44, 58, 0.45)' },
        border: { color: '#2c2c3a' },
      },
      y: {
        ticks: {
          color: '#9a9aae',
          font: { family: "'Titillium Web', sans-serif", size: 11 },
        },
        grid: { color: 'rgba(44, 44, 58, 0.45)' },
        border: { color: '#2c2c3a' },
      },
    },
  };

  function cacheKey(a, b) {
    const pair = [a, b].sort((x, y) => x - y);
    return `${pair[0]}-${pair[1]}`;
  }

  function getDriver(number) {
    return driverMap.get(String(number)) || null;
  }

  function showMainState(id) {
    stateEmpty.hidden = id !== 'empty';
    stateLoading.hidden = id !== 'loading';
    stateError.hidden = id !== 'error';
    resultsSection.hidden = id !== 'results';
  }

  function showWeekendState(id) {
    weekendPrompt.hidden = id !== 'prompt';
    weekendLoading.hidden = id !== 'loading';
    weekendError.hidden = id !== 'error';
    weekendResults.hidden = id !== 'results';
  }

  function showTelemetryState(id) {
    if (telemetryPrompt) telemetryPrompt.hidden = id !== 'prompt';
    if (telemetryLoading) telemetryLoading.hidden = id !== 'loading';
    if (telemetryError) telemetryError.hidden = id !== 'error';
    if (telemetryResults) telemetryResults.hidden = id !== 'results';
  }

  function isTelemetryTabActive() {
    const tab = document.getElementById('tab-telemetry');
    return tab && tab.classList.contains('is-active');
  }

  function getTelemetrySessionContext() {
    const sessionKey = telemetrySessionSelect ? telemetrySessionSelect.value : '';
    const meetingKey = telemetryMeetingSelect ? telemetryMeetingSelect.value : '';
    if (!sessionKey || !meetingKey) return null;

    const meeting = getMeeting(meetingKey);
    if (!meeting) return null;

    const session = meeting.sessions.find(
      (s) => String(s.sessionKey) === String(sessionKey),
    );
    if (!session) return null;

    return { meeting, session, sessionKey: String(sessionKey) };
  }

  function populateSessionSelect(selectEl, sectionEl, meetingKey) {
    if (!selectEl) return;

    const meeting = getMeeting(meetingKey);
    selectEl.innerHTML = '<option value="">— Select a session —</option>';

    if (!meeting) {
      if (sectionEl) sectionEl.hidden = true;
      return;
    }

    meeting.sessions.forEach((s) => {
      const opt = el('option');
      opt.value = s.sessionKey;
      opt.textContent = s.sessionName;
      selectEl.appendChild(opt);
    });

    if (sectionEl) sectionEl.hidden = false;
  }

  function syncWeekendSelectorsToTelemetry() {
    if (syncingSelectors || !telemetryMeetingSelect || !meetingSelect) return;
    syncingSelectors = true;

    telemetryMeetingSelect.value = meetingSelect.value;
    populateSessionSelect(
      telemetrySessionSelect,
      telemetrySessionSection,
      meetingSelect.value,
    );
    if (telemetrySessionSelect && compareSessionSelect) {
      telemetrySessionSelect.value = compareSessionSelect.value;
    }

    syncingSelectors = false;
  }

  function syncTelemetrySelectorsToWeekend() {
    if (syncingSelectors || !telemetryMeetingSelect || !meetingSelect) return;
    syncingSelectors = true;

    meetingSelect.value = telemetryMeetingSelect.value;
    populateSessionSelect(
      compareSessionSelect,
      compareSessionSection,
      telemetryMeetingSelect.value,
    );
    if (compareSessionSelect && telemetrySessionSelect) {
      compareSessionSelect.value = telemetrySessionSelect.value;
    }

    syncingSelectors = false;
  }

  function telemetryLoadKey(sessionKey) {
    return `${sessionKey}-${selectedD1}-${selectedD2}`;
  }

  function buildProgressLabels(count) {
    if (count <= 1) return ['0%'];
    return Array.from({ length: count }, (_, i) =>
      `${Math.round((i / (count - 1)) * 100)}%`,
    );
  }

  function resampleByProgress(values, lapProgress, pointCount) {
    if (!Array.isArray(values) || values.length === 0) return [];
    const progress = Array.isArray(lapProgress) && lapProgress.length === values.length
      ? lapProgress
      : buildLapProgress(values.length);

    const result = [];
    for (let i = 0; i < pointCount; i += 1) {
      const target = pointCount <= 1 ? 0 : Math.round((i / (pointCount - 1)) * 100);
      let bestIdx = 0;
      let bestDiff = Infinity;
      for (let j = 0; j < progress.length; j += 1) {
        const diff = Math.abs(progress[j] - target);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = j;
        }
      }
      result.push(values[bestIdx]);
    }
    return result;
  }

  function buildLapProgress(length) {
    if (length <= 1) return [0];
    return Array.from({ length }, (_, i) => Math.round((i / (length - 1)) * 100));
  }

  function destroyTelemetryCharts() {
    if (compareSpeedChart) {
      compareSpeedChart.destroy();
      compareSpeedChart = null;
    }
    if (compareTbChart) {
      compareTbChart.destroy();
      compareTbChart = null;
    }
  }

  function formatTimeDelta(seconds) {
    if (seconds == null || Number.isNaN(seconds)) return unavailableLabel();
    const rounded = Math.round(seconds * 1000) / 1000;
    if (rounded === 0) return '0.000';
    return rounded > 0 ? `+${rounded.toFixed(3)}` : rounded.toFixed(3);
  }

  function formatSpeedDelta(kmh) {
    if (kmh == null || Number.isNaN(kmh)) return unavailableLabel();
    const rounded = Math.round(kmh);
    if (rounded === 0) return '0';
    return rounded > 0 ? `+${rounded}` : String(rounded);
  }

  function addLapSummaryRow(tbody, label, left, right, deltaDisplay, rowIndex, compareMode) {
    const tr = el('tr');
    if (rowIndex % 2 === 1) tr.classList.add('f1-compare-row--alt');

    const th = el('th', 'f1-compare-metric', label);
    th.scope = 'row';
    tr.appendChild(th);

    const better = compareMode && left.available && right.available
      ? pickBetter(left.raw, right.raw, compareMode)
      : null;

    [left, right].forEach((item, idx) => {
      const td = el('td', 'f1-compare-value');
      td.textContent = item.display;
      if (!item.available) td.classList.add('f1-compare-value--na');
      if (better === idx) td.classList.add('f1-compare-value--better');
      tr.appendChild(td);
    });

    const deltaTd = el('td', 'f1-compare-value f1-compare-value--delta');
    deltaTd.textContent = deltaDisplay;
    if (deltaDisplay === unavailableLabel()) deltaTd.classList.add('f1-compare-value--na');
    tr.appendChild(deltaTd);

    tbody.appendChild(tr);
  }

  function getSectorRaw(sectors, index) {
    const entry = sectors?.sectors?.[index];
    return entry?.duration ?? null;
  }

  function getSectorDisplay(sectors, index) {
    const entry = sectors?.sectors?.[index];
    if (entry?.timeFormatted) return entry.timeFormatted;
    return unavailableLabel();
  }

  function renderLapSummaryTable(d1Payload, d2Payload) {
    if (!lapSummaryBody || !seasonData) return;
    lapSummaryBody.innerHTML = '';

    const sameTeam = isSameTeam(seasonData.d1, seasonData.d2);
    if (lapSummaryCol1) lapSummaryCol1.textContent = formatColumnHeader(seasonData.d1, 0, sameTeam);
    if (lapSummaryCol2) lapSummaryCol2.textContent = formatColumnHeader(seasonData.d2, 1, sameTeam);

    const d1Lap = d1Payload.fastestLap?.lapDuration ?? null;
    const d2Lap = d2Payload.fastestLap?.lapDuration ?? null;
    const d1Top = d1Payload.stats?.topSpeed ?? null;
    const d2Top = d2Payload.stats?.topSpeed ?? null;
    const d1Avg = d1Payload.stats?.averageSpeed ?? null;
    const d2Avg = d2Payload.stats?.averageSpeed ?? null;

    const rows = [
      {
        label: 'Best Lap Time',
        left: cell(d1Payload.fastestLap?.lapTimeFormatted ?? unavailableLabel(), d1Lap, d1Lap != null),
        right: cell(d2Payload.fastestLap?.lapTimeFormatted ?? unavailableLabel(), d2Lap, d2Lap != null),
        delta: formatTimeDelta(d1Lap != null && d2Lap != null ? d1Lap - d2Lap : null),
        compare: 'lower',
      },
      {
        label: 'Sector 1',
        left: cell(getSectorDisplay(d1Payload.sectors, 0), getSectorRaw(d1Payload.sectors, 0), getSectorRaw(d1Payload.sectors, 0) != null),
        right: cell(getSectorDisplay(d2Payload.sectors, 0), getSectorRaw(d2Payload.sectors, 0), getSectorRaw(d2Payload.sectors, 0) != null),
        delta: formatTimeDelta(
          getSectorRaw(d1Payload.sectors, 0) != null && getSectorRaw(d2Payload.sectors, 0) != null
            ? getSectorRaw(d1Payload.sectors, 0) - getSectorRaw(d2Payload.sectors, 0)
            : null,
        ),
        compare: 'lower',
      },
      {
        label: 'Sector 2',
        left: cell(getSectorDisplay(d1Payload.sectors, 1), getSectorRaw(d1Payload.sectors, 1), getSectorRaw(d1Payload.sectors, 1) != null),
        right: cell(getSectorDisplay(d2Payload.sectors, 1), getSectorRaw(d2Payload.sectors, 1), getSectorRaw(d2Payload.sectors, 1) != null),
        delta: formatTimeDelta(
          getSectorRaw(d1Payload.sectors, 1) != null && getSectorRaw(d2Payload.sectors, 1) != null
            ? getSectorRaw(d1Payload.sectors, 1) - getSectorRaw(d2Payload.sectors, 1)
            : null,
        ),
        compare: 'lower',
      },
      {
        label: 'Sector 3',
        left: cell(getSectorDisplay(d1Payload.sectors, 2), getSectorRaw(d1Payload.sectors, 2), getSectorRaw(d1Payload.sectors, 2) != null),
        right: cell(getSectorDisplay(d2Payload.sectors, 2), getSectorRaw(d2Payload.sectors, 2), getSectorRaw(d2Payload.sectors, 2) != null),
        delta: formatTimeDelta(
          getSectorRaw(d1Payload.sectors, 2) != null && getSectorRaw(d2Payload.sectors, 2) != null
            ? getSectorRaw(d1Payload.sectors, 2) - getSectorRaw(d2Payload.sectors, 2)
            : null,
        ),
        compare: 'lower',
      },
      {
        label: 'Top Speed',
        left: cell(d1Top != null ? `${d1Top} km/h` : unavailableLabel(), d1Top, d1Top != null),
        right: cell(d2Top != null ? `${d2Top} km/h` : unavailableLabel(), d2Top, d2Top != null),
        delta: formatSpeedDelta(d1Top != null && d2Top != null ? d1Top - d2Top : null),
        compare: 'higher',
      },
      {
        label: 'Average Speed',
        left: cell(d1Avg != null ? `${d1Avg} km/h` : unavailableLabel(), d1Avg, d1Avg != null),
        right: cell(d2Avg != null ? `${d2Avg} km/h` : unavailableLabel(), d2Avg, d2Avg != null),
        delta: formatSpeedDelta(d1Avg != null && d2Avg != null ? d1Avg - d2Avg : null),
        compare: 'higher',
      },
    ];

    rows.forEach((row, idx) => {
      addLapSummaryRow(lapSummaryBody, row.label, row.left, row.right, row.delta, idx, row.compare);
    });
  }

  function buildCompareSpeedChart(d1Payload, d2Payload) {
    if (!compareSpeedCanvas || typeof Chart === 'undefined') return;
    destroyTelemetryCharts();

    const sameTeam = seasonData ? isSameTeam(seasonData.d1, seasonData.d2) : false;
    const labels = buildProgressLabels(TELEMETRY_RESAMPLE_POINTS);

    const d1Speed = resampleByProgress(
      d1Payload.telemetry.speed,
      d1Payload.telemetry.lapProgress,
      TELEMETRY_RESAMPLE_POINTS,
    );
    const d2Speed = resampleByProgress(
      d2Payload.telemetry.speed,
      d2Payload.telemetry.lapProgress,
      TELEMETRY_RESAMPLE_POINTS,
    );

    const d1Gear = resampleByProgress(
      d1Payload.telemetry.gear,
      d1Payload.telemetry.lapProgress,
      TELEMETRY_RESAMPLE_POINTS,
    );
    const d2Gear = resampleByProgress(
      d2Payload.telemetry.gear,
      d2Payload.telemetry.lapProgress,
      TELEMETRY_RESAMPLE_POINTS,
    );

    compareSpeedChart = new Chart(compareSpeedCanvas, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            ...buildLineDataset(seasonData.d1, 0, d1Speed, sameTeam),
            pointRadius: 0,
            pointHoverRadius: 4,
            fill: false,
            tension: 0.25,
          },
          {
            ...buildLineDataset(seasonData.d2, 1, d2Speed, sameTeam),
            pointRadius: 0,
            pointHoverRadius: 4,
            fill: false,
            tension: 0.25,
          },
        ],
      },
      options: {
        ...CHART_DEFAULTS,
        plugins: {
          ...CHART_DEFAULTS.plugins,
          tooltip: {
            ...CHART_DEFAULTS.plugins.tooltip,
            callbacks: {
              title: (items) => items[0]?.label || '',
              label: (ctx) => ` ${ctx.dataset.label}: ${ctx.parsed.y} km/h`,
              afterBody: (items) => {
                const idx = items[0].dataIndex;
                const gearData = items[0].datasetIndex === 0 ? d1Gear : d2Gear;
                const g = gearData[idx];
                return g != null && g > 0 ? [` Gear: ${g}`] : [];
              },
            },
          },
        },
        scales: {
          x: {
            ...CHART_DEFAULTS.scales.x,
            ticks: { ...CHART_DEFAULTS.scales.x.ticks, maxRotation: 0, maxTicksLimit: 7 },
            title: {
              display: true,
              text: 'Lap progress',
              color: '#9a9aae',
              font: { family: "'Titillium Web', sans-serif", size: 11 },
            },
          },
          y: {
            ...CHART_DEFAULTS.scales.y,
            grace: '8%',
            title: {
              display: true,
              text: 'km/h',
              color: '#9a9aae',
              font: { family: "'Titillium Web', sans-serif", size: 11 },
            },
          },
        },
      },
    });
  }

  function buildCompareThrottleBrakeChart(d1Payload, d2Payload) {
    if (!compareTbCanvas || typeof Chart === 'undefined') return;

    const sameTeam = seasonData ? isSameTeam(seasonData.d1, seasonData.d2) : false;
    const labels = buildProgressLabels(TELEMETRY_RESAMPLE_POINTS);

    const d1Throttle = resampleByProgress(
      d1Payload.telemetry.throttle,
      d1Payload.telemetry.lapProgress,
      TELEMETRY_RESAMPLE_POINTS,
    );
    const d2Throttle = resampleByProgress(
      d2Payload.telemetry.throttle,
      d2Payload.telemetry.lapProgress,
      TELEMETRY_RESAMPLE_POINTS,
    );
    const d1Brake = resampleByProgress(
      d1Payload.telemetry.brake,
      d1Payload.telemetry.lapProgress,
      TELEMETRY_RESAMPLE_POINTS,
    );
    const d2Brake = resampleByProgress(
      d2Payload.telemetry.brake,
      d2Payload.telemetry.lapProgress,
      TELEMETRY_RESAMPLE_POINTS,
    );

    const d1Label = formatColumnHeader(seasonData.d1, 0, sameTeam);
    const d2Label = formatColumnHeader(seasonData.d2, 1, sameTeam);
    const d2Dash = sameTeam ? [7, 5] : [6, 3];

    compareTbChart = new Chart(compareTbCanvas, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: `${d1Label} · Throttle`,
            data: d1Throttle,
            borderColor: '#2ecc71',
            backgroundColor: 'rgba(46, 204, 113, 0.08)',
            borderWidth: 2,
            pointRadius: 0,
            fill: false,
            tension: 0.15,
            order: 3,
          },
          {
            label: `${d1Label} · Brake`,
            data: d1Brake,
            borderColor: '#ff4444',
            backgroundColor: 'rgba(255, 68, 68, 0.06)',
            borderWidth: 2,
            pointRadius: 0,
            fill: false,
            stepped: 'before',
            order: 2,
          },
          {
            label: `${d2Label} · Throttle`,
            data: d2Throttle,
            borderColor: '#2ecc71',
            borderDash: d2Dash,
            backgroundColor: 'transparent',
            borderWidth: 2,
            pointRadius: 0,
            fill: false,
            tension: 0.15,
            order: 1,
          },
          {
            label: `${d2Label} · Brake`,
            data: d2Brake,
            borderColor: '#ff6666',
            borderDash: d2Dash,
            backgroundColor: 'transparent',
            borderWidth: 2,
            pointRadius: 0,
            fill: false,
            stepped: 'before',
            order: 0,
          },
        ],
      },
      options: {
        ...CHART_DEFAULTS,
        plugins: {
          ...CHART_DEFAULTS.plugins,
          compareBrakeZones: {
            zones: [
              { brakeData: d1Brake, color: 'rgba(225, 6, 0, 0.14)' },
              { brakeData: d2Brake, color: 'rgba(255, 102, 102, 0.10)' },
            ],
          },
          tooltip: {
            ...CHART_DEFAULTS.plugins.tooltip,
            callbacks: {
              title: (items) => items[0]?.label || '',
              label: (ctx) => {
                const val = ctx.parsed.y;
                if (ctx.dataset.label.includes('Brake') && val <= 0) {
                  return ` ${ctx.dataset.label}: off`;
                }
                return ` ${ctx.dataset.label}: ${val}%`;
              },
            },
          },
        },
        scales: {
          x: {
            ...CHART_DEFAULTS.scales.x,
            ticks: { ...CHART_DEFAULTS.scales.x.ticks, maxRotation: 0, maxTicksLimit: 7 },
            title: {
              display: true,
              text: 'Lap progress',
              color: '#9a9aae',
              font: { family: "'Titillium Web', sans-serif", size: 11 },
            },
          },
          y: {
            ...CHART_DEFAULTS.scales.y,
            min: 0,
            max: 100,
            title: {
              display: true,
              text: '%',
              color: '#9a9aae',
              font: { family: "'Titillium Web', sans-serif", size: 11 },
            },
          },
        },
      },
      plugins: [compareBrakeZonePlugin],
    });
  }

  function formatLapRef(payload) {
    const lap = payload?.fastestLap;
    if (!lap) return 'fastest lap';
    if (lap.lapNumber != null) return `lap ${lap.lapNumber}`;
    return lap.lapTimeFormatted ? `fastest lap (${lap.lapTimeFormatted})` : 'fastest lap';
  }

  function renderTelemetryComparison(d1Payload, d2Payload, context) {
    if (telemetryContext && context) {
      telemetryContext.textContent =
        `${context.meeting.meetingName} · ${context.session.sessionName} · Fastest lap per driver · ${formatLapRef(d1Payload)} vs ${formatLapRef(d2Payload)}`;
    }

    if (compareSpeedSub) {
      compareSpeedSub.textContent = 'Speed traces aligned by lap progress — each driver\'s fastest lap in the session';
    }

    buildCompareSpeedChart(d1Payload, d2Payload);
    buildCompareThrottleBrakeChart(d1Payload, d2Payload);
    renderLapSummaryTable(d1Payload, d2Payload);
    showTelemetryState('results');
  }

  async function fetchTelemetryPayload(sessionKey, driverNumber) {
    const key = `${sessionKey}-${driverNumber}`;
    if (telemetryCache.has(key)) return telemetryCache.get(key);

    const res = await fetch(
      `/telemetry/api/telemetry?session_key=${sessionKey}&driver_number=${driverNumber}`,
      { headers: { Accept: 'application/json' } },
    );
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || 'Failed to load telemetry.');
    telemetryCache.set(key, body);
    return body;
  }

  function resetTelemetryPanel() {
    loadedTelemetryKey = null;
    destroyTelemetryCharts();
    showTelemetryState('prompt');
  }

  async function loadTelemetryComparison(forceReload) {
    if (!selectedD1 || !selectedD2) {
      resetTelemetryPanel();
      return;
    }

    const context = getTelemetrySessionContext();
    if (!context) {
      loadedTelemetryKey = null;
      destroyTelemetryCharts();
      showTelemetryState('prompt');
      return;
    }

    const loadKey = telemetryLoadKey(context.sessionKey);
    if (!forceReload && loadKey === loadedTelemetryKey) return;

    showTelemetryState('loading');
    destroyTelemetryCharts();

    try {
      const [d1Payload, d2Payload] = await Promise.all([
        fetchTelemetryPayload(context.sessionKey, selectedD1),
        fetchTelemetryPayload(context.sessionKey, selectedD2),
      ]);

      loadedTelemetryKey = loadKey;
      renderTelemetryComparison(d1Payload, d2Payload, context);
    } catch (err) {
      loadedTelemetryKey = null;
      if (telemetryErrorMsg) telemetryErrorMsg.textContent = err.message || 'Something went wrong.';
      showTelemetryState('error');
    }
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function posClass(position) {
    if (position === 1) return 'f1-pos--first';
    if (position === 2) return 'f1-pos--second';
    if (position === 3) return 'f1-pos--third';
    return '';
  }

  function getEnrichedDriver(driverNumber) {
    const base = getDriver(driverNumber);
    if (!base || !seasonData) return base;
    const num = Number(driverNumber);
    if (num === Number(selectedD1)) return { ...base, ...seasonData.d1 };
    if (num === Number(selectedD2)) return { ...base, ...seasonData.d2 };
    return base;
  }

  function renderDriverCard(container, driver) {
    if (!container) return;
    container.innerHTML = '';
    if (!driver) {
      container.hidden = true;
      return;
    }

    container.hidden = false;
    container.style.setProperty('--team-colour', driver.teamColour);

    const card = el('div', 'f1-card f1-compare-hero-card');
    const body = el('div', 'f1-card-body');

    const row = el('div', 'd-flex align-items-center gap-3');
    if (driver.headshotUrl) {
      const img = el('img', 'f1-compare-hero-photo');
      img.src = driver.headshotUrl;
      img.alt = driver.fullName;
      img.decoding = 'async';
      img.onerror = function onErr() { this.style.display = 'none'; };
      row.appendChild(img);
    }

    const info = el('div');
    info.appendChild(el('span', 'f1-eyebrow', driver.teamName));
    info.appendChild(el('h3', 'f1-compare-hero-name mt-1 mb-1', driver.fullName));
    const meta = el('div', 'f1-page-hero-meta');
    meta.appendChild(el('span', 'f1-badge-number', `#${driver.driverNumber}`));
    if (driver.nameAcronym) meta.appendChild(el('span', 'f1-badge-acronym', driver.nameAcronym));
    info.appendChild(meta);

    if (driver.position != null) {
      const badge = el('span', 'f1-pill mt-2 d-inline-block', `Championship P${driver.position}`);
      info.appendChild(badge);
    }

    row.appendChild(info);
    body.appendChild(row);
    card.appendChild(body);
    container.appendChild(card);
  }

  function updatePickerCards() {
    renderDriverCard(driver1Preview, selectedD1 ? getEnrichedDriver(selectedD1) : null);
    renderDriverCard(driver2Preview, selectedD2 ? getEnrichedDriver(selectedD2) : null);
  }

  function renderH2HBanner(d1, d2, races) {
    if (!h2hBanner) return;
    h2hBanner.innerHTML = '';

    const sameTeam = isSameTeam(d1, d2);
    if (sameTeam) h2hBanner.classList.add('f1-compare-h2h--same-team');
    else h2hBanner.classList.remove('f1-compare-h2h--same-team');

    const comparable = races.filter((r) => {
      const a = r.d1;
      const b = r.d2;
      return a && b && a.position != null && b.position != null && !a.dns && !a.dsq && !b.dns && !b.dsq;
    });

    const total = comparable.length;
    const d1Ahead = d1.timesAhead || 0;
    const d2Ahead = d2.timesAhead || 0;

    let leader;
    let leaderCount;
    let trailerCount;
    if (d1Ahead > d2Ahead) {
      leader = d1;
      leaderCount = d1Ahead;
      trailerCount = d2Ahead;
    } else if (d2Ahead > d1Ahead) {
      leader = d2;
      leaderCount = d2Ahead;
      trailerCount = d1Ahead;
    } else {
      leader = null;
      leaderCount = d1Ahead;
      trailerCount = d2Ahead;
    }

    const text = el('p', 'f1-compare-h2h-text mb-2');
    if (leader && total > 0) {
      text.textContent = `${leader.nameAcronym || leader.fullName} leads ${leader === d1 ? (d2.nameAcronym || d2.fullName) : (d1.nameAcronym || d1.fullName)} · ${leaderCount} – ${trailerCount} across ${total} race${total !== 1 ? 's' : ''}`;
    } else if (total > 0) {
      text.textContent = `Head-to-head tied · ${d1Ahead} – ${d2Ahead} across ${total} races`;
    } else {
      text.textContent = 'No direct head-to-head race results yet this season.';
    }
    h2hBanner.appendChild(text);

    if (total > 0) {
      const bar = el('div', 'f1-compare-h2h-bar');
      const left = el('div', 'f1-compare-h2h-segment f1-compare-h2h-segment--d1');
      const right = el('div', 'f1-compare-h2h-segment f1-compare-h2h-segment--d2');
      left.style.flex = String(d1Ahead || 0.001);
      right.style.flex = String(d2Ahead || 0.001);
      left.style.background = d1.teamColour;
      if (sameTeam) {
        right.classList.add('f1-compare-h2h-segment--teammate');
      } else {
        right.style.background = d2.teamColour;
      }
      bar.appendChild(left);
      bar.appendChild(right);
      h2hBanner.appendChild(bar);

      if (sameTeam) {
        const legend = el('div', 'f1-compare-h2h-legend');
        [
          { driver: d1, dashed: false },
          { driver: d2, dashed: true },
        ].forEach(({ driver, dashed }) => {
          const item = el('span', 'f1-compare-h2h-legend-item');
          const swatch = el('span', `f1-compare-h2h-legend-swatch${dashed ? ' f1-compare-h2h-legend-swatch--dashed' : ''}`);
          if (!dashed) swatch.style.background = driver.teamColour;
          item.appendChild(swatch);
          item.appendChild(document.createTextNode(`${driver.nameAcronym || driver.fullName} (#${driver.driverNumber})`));
          legend.appendChild(item);
        });
        h2hBanner.appendChild(legend);
      }
    }
  }

  function unavailableLabel() {
    return 'N/A';
  }

  function cell(display, raw, available) {
    return { display: display ?? unavailableLabel(), raw, available: available !== false };
  }

  function parseTimeSeconds(value) {
    if (value == null || Number.isNaN(value)) return null;
    if (typeof value === 'number') return value;
    const parts = String(value).split(':');
    if (parts.length === 2) {
      const mins = Number(parts[0]);
      const secs = Number(parts[1]);
      if (Number.isNaN(mins) || Number.isNaN(secs)) return null;
      return mins * 60 + secs;
    }
    return null;
  }

  
  function pickBetter(raw1, raw2, mode) {
    if (raw1 == null || raw2 == null || Number.isNaN(raw1) || Number.isNaN(raw2)) return null;
    if (mode === 'higher') {
      if (raw1 > raw2) return 0;
      if (raw2 > raw1) return 1;
      return null;
    }
    if (mode === 'lower') {
      if (raw1 < raw2) return 0;
      if (raw2 < raw1) return 1;
      return null;
    }
    return null;
  }

  function addAnalyticsRow(tbody, label, left, right, rowIndex, compareMode) {
    const tr = el('tr');
    if (rowIndex % 2 === 1) tr.classList.add('f1-compare-row--alt');

    const th = el('th', 'f1-compare-metric', label);
    th.scope = 'row';
    tr.appendChild(th);

    const better = compareMode && left.available && right.available
      ? pickBetter(left.raw, right.raw, compareMode)
      : null;

    [left, right].forEach((item, idx) => {
      const td = el('td', 'f1-compare-value');
      td.textContent = item.display;
      if (!item.available) td.classList.add('f1-compare-value--na');
      if (better === idx) td.classList.add('f1-compare-value--better');
      tr.appendChild(td);
    });

    tbody.appendChild(tr);
  }

  function renderSeasonStatsTable(d1, d2) {
    if (!seasonStatsBody) return;
    seasonStatsBody.innerHTML = '';

    const sameTeam = isSameTeam(d1, d2);
    if (seasonCol1) seasonCol1.textContent = formatColumnHeader(d1, 0, sameTeam);
    if (seasonCol2) seasonCol2.textContent = formatColumnHeader(d2, 1, sameTeam);

    const stats = [
      {
        label: 'Championship Points',
        left: cell(String(d1.points ?? 0), d1.points ?? 0, d1.points != null),
        right: cell(String(d2.points ?? 0), d2.points ?? 0, d2.points != null),
        compare: 'higher',
      },
      {
        label: 'Championship Position',
        left: cell(d1.position != null ? `P${d1.position}` : unavailableLabel(), d1.position, d1.position != null),
        right: cell(d2.position != null ? `P${d2.position}` : unavailableLabel(), d2.position, d2.position != null),
        compare: 'lower',
      },
      {
        label: 'Race Wins',
        left: cell(String(d1.wins ?? 0), d1.wins ?? 0, true),
        right: cell(String(d2.wins ?? 0), d2.wins ?? 0, true),
        compare: 'higher',
      },
      {
        label: 'Podiums',
        left: cell(String(d1.podiums ?? 0), d1.podiums ?? 0, true),
        right: cell(String(d2.podiums ?? 0), d2.podiums ?? 0, true),
        compare: 'higher',
      },
      {
        label: 'Points Finishes',
        left: cell(String(d1.pointsFinishes ?? 0), d1.pointsFinishes ?? 0, true),
        right: cell(String(d2.pointsFinishes ?? 0), d2.pointsFinishes ?? 0, true),
        compare: 'higher',
      },
      {
        label: 'Times Ahead in H2H',
        left: cell(String(d1.timesAhead ?? 0), d1.timesAhead ?? 0, true),
        right: cell(String(d2.timesAhead ?? 0), d2.timesAhead ?? 0, true),
        compare: 'higher',
      },
    ];

    stats.forEach((stat, idx) => {
      addAnalyticsRow(seasonStatsBody, stat.label, stat.left, stat.right, idx, stat.compare);
    });
  }

  function chartPositionValue(result) {
    if (!result || result.dsq) return null;
    if (result.dnf || result.dns || result.position == null) return 21;
    return result.position;
  }

  function buildLineDataset(driver, driverIndex, data, sameTeam, fill) {
    const style = chartDriverStyle(driver, driverIndex, sameTeam);
    return {
      label: formatColumnHeader(driver, driverIndex, sameTeam),
      data,
      borderColor: style.borderColor,
      backgroundColor: style.backgroundColor,
      borderWidth: 2,
      borderDash: style.borderDash,
      pointRadius: 4,
      pointHoverRadius: 6,
      pointStyle: style.pointStyle,
      pointBorderWidth: style.pointBorderWidth || 0,
      pointBorderColor: style.pointBorderColor || style.borderColor,
      spanGaps: false,
      tension: 0.2,
      fill: fill ?? false,
    };
  }

  function buildPositionsChart(data) {
    if (!positionsCanvas || typeof Chart === 'undefined') return;
    if (positionsChart) positionsChart.destroy();

    const sameTeam = isSameTeam(data.d1, data.d2);
    const labels = data.races.map((r) => {
      const name = r.circuitShortName || r.sessionName;
      return r.sessionName === 'Sprint' ? `${name} (S)` : name;
    });

    const d1Data = data.races.map((r) => chartPositionValue(r.d1));
    const d2Data = data.races.map((r) => chartPositionValue(r.d2));

    positionsChart = new Chart(positionsCanvas, {
      type: 'line',
      data: {
        labels,
        datasets: [
          buildLineDataset(data.d1, 0, d1Data, sameTeam),
          buildLineDataset(data.d2, 1, d2Data, sameTeam),
        ],
      },
      options: {
        ...CHART_DEFAULTS,
        plugins: {
          ...CHART_DEFAULTS.plugins,
          tooltip: {
            ...CHART_DEFAULTS.plugins.tooltip,
            callbacks: {
              label(ctx) {
                const race = data.races[ctx.dataIndex];
                const result = ctx.datasetIndex === 0 ? race.d1 : race.d2;
                if (!result) return `${ctx.dataset.label}: —`;
                return ` ${ctx.dataset.label}: ${result.status}`;
              },
            },
          },
        },
        scales: {
          x: CHART_DEFAULTS.scales.x,
          y: {
            ...CHART_DEFAULTS.scales.y,
            reverse: true,
            min: 1,
            max: 21,
            ticks: {
              ...CHART_DEFAULTS.scales.y.ticks,
              stepSize: 2,
              callback(v) {
                if (v === 21) return 'DNF / DNS';
                return v <= 20 ? `P${v}` : '';
              },
            },
            title: {
              display: true,
              text: 'Position',
              color: '#9a9aae',
              font: { family: "'Titillium Web', sans-serif", size: 11 },
            },
          },
        },
      },
    });
  }

  function buildPointsChart(data) {
    if (!pointsCanvas || typeof Chart === 'undefined') return;
    if (pointsChart) pointsChart.destroy();

    const sameTeam = isSameTeam(data.d1, data.d2);
    let cum1 = 0;
    let cum2 = 0;
    const labels = [];
    const pts1 = [];
    const pts2 = [];

    data.races.forEach((race) => {
      const name = race.circuitShortName || race.sessionName;
      labels.push(race.sessionName === 'Sprint' ? `${name} (S)` : name);
      cum1 += race.d1 && !race.d1.dns && !race.d1.dsq ? (race.d1.points || 0) : 0;
      cum2 += race.d2 && !race.d2.dns && !race.d2.dsq ? (race.d2.points || 0) : 0;
      pts1.push(cum1);
      pts2.push(cum2);
    });

    pointsChart = new Chart(pointsCanvas, {
      type: 'line',
      data: {
        labels,
        datasets: [
          buildLineDataset(data.d1, 0, pts1, sameTeam, true),
          buildLineDataset(data.d2, 1, pts2, sameTeam, true),
        ],
      },
      options: {
        ...CHART_DEFAULTS,
        scales: {
          x: CHART_DEFAULTS.scales.x,
          y: {
            ...CHART_DEFAULTS.scales.y,
            beginAtZero: true,
            title: {
              display: true,
              text: 'Points',
              color: '#9a9aae',
              font: { family: "'Titillium Web', sans-serif", size: 11 },
            },
          },
        },
      },
    });
  }

  function renderSeasonResults(data) {
    seasonData = data;
    const sameTeam = isSameTeam(data.d1, data.d2);
    setSameTeamMode(sameTeam);
    updatePickerCards();
    renderH2HBanner(data.d1, data.d2, data.races);
    renderSeasonStatsTable(data.d1, data.d2);
    buildPositionsChart(data);
    buildPointsChart(data);
    showMainState('results');
  }

  async function fetchSeasonData(d1, d2) {
    const key = cacheKey(d1, d2);
    if (seasonCache.has(key)) return seasonCache.get(key);

    const res = await fetch(`/compare/api/season?d1=${d1}&d2=${d2}`, {
      headers: { Accept: 'application/json' },
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || 'Failed to load season comparison.');
    seasonCache.set(key, body);
    return body;
  }

  async function loadSeasonComparison() {
    if (!selectedD1 || !selectedD2 || selectedD1 === selectedD2) {
      showMainState('empty');
      return;
    }

    showMainState('loading');

    try {
      const data = await fetchSeasonData(selectedD1, selectedD2);
      renderSeasonResults(data);
      resetWeekendPanel();
    } catch (err) {
      stateErrorMsg.textContent = err.message || 'Something went wrong.';
      showMainState('error');
    }
  }

  function resetWeekendPanel() {
    if (meetingSelect) meetingSelect.value = '';
    if (compareSessionSelect) {
      compareSessionSelect.innerHTML = '<option value="">— Select a session —</option>';
      compareSessionSelect.value = '';
    }
    if (compareSessionSection) compareSessionSection.hidden = true;
    if (telemetryMeetingSelect) telemetryMeetingSelect.value = '';
    if (telemetrySessionSelect) {
      telemetrySessionSelect.innerHTML = '<option value="">— Select a session —</option>';
      telemetrySessionSelect.value = '';
    }
    if (telemetrySessionSection) telemetrySessionSection.hidden = true;
    showWeekendState('prompt');
    resetTelemetryPanel();
  }

  function getMeeting(meetingKey) {
    return meetings.find((m) => String(m.meetingKey) === String(meetingKey)) || null;
  }

  function populateCompareSessions(meetingKey) {
    populateSessionSelect(compareSessionSelect, compareSessionSection, meetingKey);
  }

  function populateTelemetrySessions(meetingKey) {
    populateSessionSelect(telemetrySessionSelect, telemetrySessionSection, meetingKey);
  }

  function renderWeekendResults(payload) {
    if (weekendContext) {
      weekendContext.textContent = `${payload.meetingName} · ${payload.sessionName}`;
    }

    const sameTeam = seasonData ? isSameTeam(seasonData.d1, seasonData.d2) : false;
    if (weekendCol1 && seasonData) {
      weekendCol1.textContent = formatColumnHeader(seasonData.d1, 0, sameTeam);
    }
    if (weekendCol2 && seasonData) {
      weekendCol2.textContent = formatColumnHeader(seasonData.d2, 1, sameTeam);
    }

    renderWeekendTable(payload);
    showWeekendState('results');
  }

  function formatDisplayOrNA(formatted, rawAvailable) {
    if (!rawAvailable && formatted == null) return unavailableLabel();
    return formatted ?? unavailableLabel();
  }

  function sharedRaceMetricRows(d1, d2) {
    return [
      {
        label: 'Finish Position',
        left: cell(d1?.status ?? unavailableLabel(), d1?.position ?? null, d1?.position != null && !d1?.dns && !d1?.dsq),
        right: cell(d2?.status ?? unavailableLabel(), d2?.position ?? null, d2?.position != null && !d2?.dns && !d2?.dsq),
        compare: 'lower',
      },
      {
        label: 'Position Change',
        left: cell(formatDisplayOrNA(d1?.positionChangeFormatted, d1?.positionChange != null), d1?.positionChange ?? null, d1?.positionChange != null),
        right: cell(formatDisplayOrNA(d2?.positionChangeFormatted, d2?.positionChange != null), d2?.positionChange ?? null, d2?.positionChange != null),
        compare: 'higher',
      },
      {
        label: 'Points',
        left: cell(d1?.points != null ? String(d1.points) : unavailableLabel(), d1?.points ?? null, d1?.points != null),
        right: cell(d2?.points != null ? String(d2.points) : unavailableLabel(), d2?.points ?? null, d2?.points != null),
        compare: 'higher',
      },
      {
        label: 'Best Lap Time',
        left: cell(formatDisplayOrNA(d1?.bestLapFormatted, d1?.bestLap != null), parseTimeSeconds(d1?.bestLap), d1?.bestLap != null),
        right: cell(formatDisplayOrNA(d2?.bestLapFormatted, d2?.bestLap != null), parseTimeSeconds(d2?.bestLap), d2?.bestLap != null),
        compare: 'lower',
      },
      {
        label: 'Gap to Leader',
        left: cell(formatDisplayOrNA(d1?.gapToLeaderFormatted, d1?.gapToLeader != null), typeof d1?.gapToLeader === 'number' ? d1.gapToLeader : null, typeof d1?.gapToLeader === 'number'),
        right: cell(formatDisplayOrNA(d2?.gapToLeaderFormatted, d2?.gapToLeader != null), typeof d2?.gapToLeader === 'number' ? d2.gapToLeader : null, typeof d2?.gapToLeader === 'number'),
        compare: 'lower',
      },
      {
        label: 'Laps Completed',
        left: cell(d1?.laps != null ? String(d1.laps) : unavailableLabel(), d1?.laps ?? null, d1?.laps != null),
        right: cell(d2?.laps != null ? String(d2.laps) : unavailableLabel(), d2?.laps ?? null, d2?.laps != null),
        compare: 'higher',
      },
    ];
  }

  function buildGrandPrixRows(d1, d2) {
    return [
      {
        label: 'Grid Position',
        left: cell(formatDisplayOrNA(d1?.gridStatus, d1?.gridPosition != null), d1?.gridPosition ?? null, d1?.gridPosition != null),
        right: cell(formatDisplayOrNA(d2?.gridStatus, d2?.gridPosition != null), d2?.gridPosition ?? null, d2?.gridPosition != null),
        compare: 'lower',
      },
      ...sharedRaceMetricRows(d1, d2),
    ];
  }

  function buildSprintRows(d1, d2) {
    return sharedRaceMetricRows(d1, d2);
  }

  function buildQualifyingRows(d1, d2, isSprintQualifying) {
    const rows = [
      {
        label: isSprintQualifying ? 'Sprint Qualifying Position' : 'Qualifying Position',
        left: cell(d1?.status ?? unavailableLabel(), d1?.position ?? null, d1?.position != null),
        right: cell(d2?.status ?? unavailableLabel(), d2?.position ?? null, d2?.position != null),
        compare: 'lower',
      },
    ];

    if (!isSprintQualifying) {
      rows.push(
        {
          label: 'Q1 Time',
          left: cell(formatDisplayOrNA(d1?.q1Formatted, d1?.q1 != null), parseTimeSeconds(d1?.q1), d1?.q1 != null),
          right: cell(formatDisplayOrNA(d2?.q1Formatted, d2?.q1 != null), parseTimeSeconds(d2?.q1), d2?.q1 != null),
          compare: 'lower',
        },
        {
          label: 'Q2 Time',
          left: cell(formatDisplayOrNA(d1?.q2Formatted, d1?.q2 != null), parseTimeSeconds(d1?.q2), d1?.q2 != null),
          right: cell(formatDisplayOrNA(d2?.q2Formatted, d2?.q2 != null), parseTimeSeconds(d2?.q2), d2?.q2 != null),
          compare: 'lower',
        },
        {
          label: 'Q3 Time',
          left: cell(formatDisplayOrNA(d1?.q3Formatted, d1?.q3 != null), parseTimeSeconds(d1?.q3), d1?.q3 != null),
          right: cell(formatDisplayOrNA(d2?.q3Formatted, d2?.q3 != null), parseTimeSeconds(d2?.q3), d2?.q3 != null),
          compare: 'lower',
        },
      );
    }

    rows.push({
      label: 'Best Lap Time',
      left: cell(formatDisplayOrNA(d1?.durationFormatted, d1?.duration != null), parseTimeSeconds(d1?.duration), d1?.duration != null),
      right: cell(formatDisplayOrNA(d2?.durationFormatted, d2?.duration != null), parseTimeSeconds(d2?.duration), d2?.duration != null),
      compare: 'lower',
    });

    return rows;
  }

  function renderWeekendTable(payload) {
    if (!weekendTableBody) return;
    weekendTableBody.innerHTML = '';

    let rows;
    if (payload.isQualifying || payload.isSprintQualifying) {
      rows = buildQualifyingRows(payload.d1, payload.d2, payload.isSprintQualifying);
    } else if (payload.isRace) {
      rows = buildGrandPrixRows(payload.d1, payload.d2);
    } else {
      rows = buildSprintRows(payload.d1, payload.d2);
    }

    rows.forEach((row, idx) => {
      addAnalyticsRow(weekendTableBody, row.label, row.left, row.right, idx, row.compare);
    });
  }

  async function fetchRaceData(sessionKey, d1, d2) {
    const key = `${sessionKey}-${cacheKey(d1, d2)}`;
    if (raceCache.has(key)) return raceCache.get(key);

    const res = await fetch(`/compare/api/race?session_key=${sessionKey}&d1=${d1}&d2=${d2}`, {
      headers: { Accept: 'application/json' },
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || 'Failed to load session comparison.');
    raceCache.set(key, body);
    return body;
  }

  async function loadWeekendComparison() {
    const sessionKey = compareSessionSelect ? compareSessionSelect.value : '';
    if (!sessionKey || !selectedD1 || !selectedD2) {
      showWeekendState('prompt');
      loadedTelemetryKey = null;
      if (isTelemetryTabActive()) {
        loadTelemetryComparison(true);
      } else {
        resetTelemetryPanel();
      }
      return;
    }

    showWeekendState('loading');
    loadedTelemetryKey = null;

    try {
      const data = await fetchRaceData(sessionKey, selectedD1, selectedD2);
      renderWeekendResults(data);
      if (isTelemetryTabActive()) {
        loadTelemetryComparison(true);
      }
    } catch (err) {
      weekendErrorMsg.textContent = err.message || 'Something went wrong.';
      showWeekendState('error');
      if (isTelemetryTabActive()) {
        resetTelemetryPanel();
      }
    }
  }

  function onDriverChange() {
    selectedD1 = driver1Select ? Number.parseInt(driver1Select.value, 10) : null;
    selectedD2 = driver2Select ? Number.parseInt(driver2Select.value, 10) : null;

    if (Number.isNaN(selectedD1)) selectedD1 = null;
    if (Number.isNaN(selectedD2)) selectedD2 = null;

    seasonData = null;
    updatePickerCards();

    if (swapBtn) swapBtn.disabled = !(selectedD1 && selectedD2);

    if (selectedD1 && selectedD2 && selectedD1 !== selectedD2) {
      loadSeasonComparison();
    } else {
      setSameTeamMode(false);
      resetTelemetryPanel();
      showMainState('empty');
    }
  }

  function swapDrivers() {
    if (!driver1Select || !driver2Select) return;
    const tmp = driver1Select.value;
    driver1Select.value = driver2Select.value;
    driver2Select.value = tmp;
    onDriverChange();
  }

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      tabs.forEach((t) => {
        t.classList.remove('is-active');
        t.setAttribute('aria-selected', 'false');
      });
      panels.forEach((p) => { p.hidden = true; });

      tab.classList.add('is-active');
      tab.setAttribute('aria-selected', 'true');
      const panel = document.getElementById(tab.dataset.panel);
      if (panel) panel.hidden = false;

      if (tab.dataset.panel === 'panel-telemetry') {
        loadTelemetryComparison();
      }
    });
  });

  if (driver1Select) driver1Select.addEventListener('change', onDriverChange);
  if (driver2Select) driver2Select.addEventListener('change', onDriverChange);
  if (swapBtn) swapBtn.addEventListener('click', swapDrivers);
  if (retryBtn) retryBtn.addEventListener('click', loadSeasonComparison);

  if (meetingSelect) {
    meetingSelect.addEventListener('change', () => {
      populateCompareSessions(meetingSelect.value);
      syncWeekendSelectorsToTelemetry();
      showWeekendState('prompt');
      loadedTelemetryKey = null;
      if (isTelemetryTabActive()) {
        loadTelemetryComparison(true);
      } else {
        resetTelemetryPanel();
      }
    });
  }

  if (compareSessionSelect) {
    compareSessionSelect.addEventListener('change', () => {
      syncWeekendSelectorsToTelemetry();
      loadWeekendComparison();
    });
  }

  if (telemetryMeetingSelect) {
    telemetryMeetingSelect.addEventListener('change', () => {
      populateTelemetrySessions(telemetryMeetingSelect.value);
      syncTelemetrySelectorsToWeekend();
      loadedTelemetryKey = null;
      showWeekendState('prompt');
      loadTelemetryComparison(true);
    });
  }

  if (telemetrySessionSelect) {
    telemetrySessionSelect.addEventListener('change', () => {
      syncTelemetrySelectorsToWeekend();
      loadedTelemetryKey = null;
      loadTelemetryComparison(true);
      loadWeekendComparison();
    });
  }

  if (telemetryRetry) {
    telemetryRetry.addEventListener('click', () => loadTelemetryComparison(true));
  }

  showMainState('empty');
  showWeekendState('prompt');
  showTelemetryState('prompt');
}());
