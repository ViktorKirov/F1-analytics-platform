
(function () {
  'use strict';

  const { weekends } = window.F1_TELEMETRY || {};
  if (!Array.isArray(weekends)) return;

  const weekendSelect  = document.getElementById('weekendSelect');
  const sessionSection = document.getElementById('sessionSection');
  const sessionSelect  = document.getElementById('sessionSelect');
  const driverSection  = document.getElementById('driverSection');
  const driverLoading  = document.getElementById('driverLoading');
  const driverError    = document.getElementById('driverError');
  const driverSelect   = document.getElementById('driverSelect');

  const statePrompt      = document.getElementById('telemetryPrompt');
  const stateLoading     = document.getElementById('telemetryLoading');
  const stateError       = document.getElementById('telemetryError');
  const stateErrorMsg    = document.getElementById('telemetryErrorMsg');
  const retryBtn         = document.getElementById('telemetryRetry');
  const dataSection      = document.getElementById('telemetryData');
  const telemetryContext = document.getElementById('telemetryContext');

  const insightLapTime      = document.getElementById('insightLapTime');
  const insightLapNumber    = document.getElementById('insightLapNumber');
  const insightAvgSpeed     = document.getElementById('insightAvgSpeed');
  const insightTopSpeed     = document.getElementById('insightTopSpeed');
  const insightThrottle     = document.getElementById('insightThrottle');
  const insightMaxGear      = document.getElementById('insightMaxGear');
  const insightBrakingZones = document.getElementById('insightBrakingZones');

  const speedChartSub = document.getElementById('speedChartSub');

  const sectorLapBadge    = document.getElementById('sectorLapBadge');
  const sectorLapTime       = document.getElementById('sectorLapTime');
  const sectorUnavailable   = document.getElementById('sectorUnavailable');
  const sectorStrip         = document.getElementById('sectorStrip');
  const sectorCols          = [
    document.getElementById('sectorCol1'),
    document.getElementById('sectorCol2'),
    document.getElementById('sectorCol3'),
  ];
  const sectorTimes = [
    document.getElementById('sectorTime1'),
    document.getElementById('sectorTime2'),
    document.getElementById('sectorTime3'),
  ];
  const sectorPcts = [
    document.getElementById('sectorPct1'),
    document.getElementById('sectorPct2'),
    document.getElementById('sectorPct3'),
  ];

  const speedCanvas         = document.getElementById('speedChart');
  const throttleBrakeCanvas = document.getElementById('throttleBrakeChart');

  let speedChart = null;
  let throttleBrakeChart = null;
  let currentLapDuration = null;
  let currentGearData = [];
  let selectedDriver = null;
  const driverInfoMap = new Map();

  const brakeZonePlugin = {
    id: 'brakeZones',
    beforeDatasetsDraw(chart) {
      const brake = chart.config.options.plugins?.brakeZones?.brakeData;
      if (!Array.isArray(brake) || !brake.length) return;

      const { ctx, chartArea, scales } = chart;
      const { top, bottom } = chartArea;
      const height = bottom - top;

      ctx.save();
      brake.forEach((value, i) => {
        if (value <= 0) return;
        const x = scales.x.getPixelForValue(i);
        const nextX = i < brake.length - 1
          ? scales.x.getPixelForValue(i + 1)
          : x + 3;
        ctx.fillStyle = 'rgba(225, 6, 0, 0.18)';
        ctx.fillRect(x, top, Math.max(nextX - x, 2), height);
      });
      ctx.restore();
    },
  };

  function showState(id) {
    statePrompt.hidden  = id !== 'prompt';
    stateLoading.hidden = id !== 'loading';
    stateError.hidden   = id !== 'error';
    dataSection.hidden  = id !== 'data';
  }

  function getWeekend(meetingKey) {
    return weekends.find((w) => String(w.meetingKey) === String(meetingKey)) || null;
  }

  function getSessionInfo(sessionKey) {
    for (const weekend of weekends) {
      const session = weekend.sessions.find(
        (s) => String(s.sessionKey) === String(sessionKey),
      );
      if (session) return { weekend, session };
    }
    return null;
  }

  function resetDriverSelect() {
    if (!driverSelect) return;
    driverSelect.value = '';
    driverSelect.innerHTML = '<option value="">— Select a driver —</option>';
    driverSelect.hidden = true;
    driverSection.hidden = true;
    driverError.hidden = true;
    driverLoading.hidden = true;
  }

  function populateSessionSelect(meetingKey) {
    if (!sessionSelect) return;

    const weekend = getWeekend(meetingKey);
    sessionSelect.innerHTML = '<option value="">— Select a session —</option>';

    if (!weekend) {
      sessionSection.hidden = true;
      return;
    }

    weekend.sessions.forEach((s) => {
      const opt = document.createElement('option');
      opt.value = s.sessionKey;
      opt.textContent = s.sessionName;
      sessionSelect.appendChild(opt);
    });

    sessionSection.hidden = false;
  }

  function buildProgressLabels(lapProgress) {
    if (!Array.isArray(lapProgress) || lapProgress.length === 0) return ['0%'];
    return lapProgress.map((pct) => `${pct}%`);
  }

  function elapsedAtProgress(pct, lapDuration) {
    if (lapDuration == null || lapDuration <= 0) return null;
    const seconds = (pct / 100) * lapDuration;
    return seconds < 60
      ? `${seconds.toFixed(1)}s`
      : `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`;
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
          maxRotation: 0,
          autoSkip: true,
          maxTicksLimit: 7,
        },
        grid: { color: 'rgba(44, 44, 58, 0.45)' },
        border: { color: '#2c2c3a' },
        title: {
          display: true,
          text: 'Lap progress',
          color: '#9a9aae',
          font: { family: "'Titillium Web', sans-serif", size: 11 },
        },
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

  function tooltipTitle(lapProgress, index) {
    const pct = Array.isArray(lapProgress) ? lapProgress[index] : null;
    if (pct == null) return `Sample ${index + 1}`;
    const elapsed = elapsedAtProgress(pct, currentLapDuration);
    return elapsed ? `${pct}% of lap \u00B7 ${elapsed}` : `${pct}% of lap`;
  }

  function buildSpeedChart(speed, gear, lapProgress, driver) {
    if (speedChart) speedChart.destroy();
    currentGearData = gear;

    const teamColour = driver?.teamColour || '#888888';
    const label = driver?.nameAcronym || driver?.fullName || 'Speed (km/h)';

    speedChart = new Chart(speedCanvas, {
      type: 'line',
      data: {
        labels: buildProgressLabels(lapProgress),
        datasets: [{
          label,
          data: speed,
          borderColor: teamColour,
          backgroundColor: `${teamColour}22`,
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 4,
          fill: false,
          tension: 0.25,
        }],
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
                const g = currentGearData[idx];
                return g != null && g > 0 ? [` Gear: ${g}`] : [];
              },
            },
          },
        },
        scales: {
          x: CHART_DEFAULTS.scales.x,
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

  function buildThrottleBrakeChart(throttle, brake, lapProgress) {
    if (throttleBrakeChart) throttleBrakeChart.destroy();

    throttleBrakeChart = new Chart(throttleBrakeCanvas, {
      type: 'line',
      data: {
        labels: buildProgressLabels(lapProgress),
        datasets: [
          {
            label: 'Throttle (%)',
            data: throttle,
            borderColor: '#2ecc71',
            backgroundColor: 'rgba(46, 204, 113, 0.12)',
            borderWidth: 2,
            pointRadius: 0,
            pointHoverRadius: 3,
            fill: true,
            tension: 0.15,
            order: 1,
          },
          {
            label: 'Brake (%)',
            data: brake,
            borderColor: '#ff4444',
            backgroundColor: 'rgba(255, 68, 68, 0.08)',
            borderWidth: 2.5,
            pointRadius: 0,
            pointHoverRadius: 3,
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
          brakeZones: { brakeData: brake },
          tooltip: {
            ...CHART_DEFAULTS.plugins.tooltip,
            callbacks: {
              title: (items) => tooltipTitle(lapProgress, items[0].dataIndex),
              label: (ctx) => {
                const val = ctx.parsed.y;
                if (ctx.dataset.label.startsWith('Brake') && val <= 0) {
                  return ' Brake: off';
                }
                return ` ${ctx.dataset.label}: ${val}%`;
              },
            },
          },
        },
        scales: {
          x: CHART_DEFAULTS.scales.x,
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
      plugins: [brakeZonePlugin],
    });
  }

  function formatSectorPct(pct) {
    if (pct == null) return '';
    const rounded = Math.round(pct * 10) / 10;
    return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
  }

  function renderSectorAnalysis(fastestLap, sectors) {
    const lapLabel = fastestLap.lapNumber != null ? `LAP ${fastestLap.lapNumber}` : 'FASTEST LAP';

    if (sectorLapBadge) sectorLapBadge.textContent = lapLabel;
    if (sectorLapTime) sectorLapTime.textContent = fastestLap.lapTimeFormatted || '';

    const sectorData = sectors?.sectors || [];
    const hasProportions = sectors?.available === true;

    if (sectorUnavailable) sectorUnavailable.hidden = hasProportions;

    sectorCols.forEach((col, i) => {
      const entry = sectorData[i];
      const duration = entry?.duration;

      if (sectorTimes[i]) {
        sectorTimes[i].textContent = entry?.timeFormatted || '—';
      }
      if (sectorPcts[i]) {
        sectorPcts[i].textContent = formatSectorPct(entry?.percentage);
      }
      if (col) {
        col.style.flex = hasProportions && duration > 0
          ? `${duration} 1 0%`
          : '1 1 0%';
      }
    });

    if (sectorStrip) {
      sectorStrip.setAttribute(
        'aria-label',
        hasProportions
          ? `Sector breakdown: S1 ${sectorData[0]?.timeFormatted || '—'}, S2 ${sectorData[1]?.timeFormatted || '—'}, S3 ${sectorData[2]?.timeFormatted || '—'}`
          : 'Sector time breakdown',
      );
    }
  }

  function renderTelemetry(data, sessionKey, driverLabel) {
    const { fastestLap, sectors, stats, telemetry } = data;
    const lapProgress = telemetry.lapProgress || [];
    const selection = getSessionInfo(sessionKey);

    currentLapDuration = fastestLap.lapDuration;

    const lapRef = fastestLap.lapNumber != null
      ? `lap ${fastestLap.lapNumber}`
      : 'fastest lap';

    if (selection) {
      telemetryContext.textContent =
        `${driverLabel} \u00B7 ${selection.weekend.meetingName} \u00B7 ${selection.session.sessionName} \u00B7 ${lapRef}`;
    } else {
      telemetryContext.textContent = `${driverLabel} \u00B7 ${lapRef}`;
    }

    insightLapTime.textContent = fastestLap.lapTimeFormatted || '—';
    insightLapNumber.textContent = fastestLap.lapNumber != null
      ? `Lap ${fastestLap.lapNumber}`
      : 'Fastest lap in session';
    insightAvgSpeed.textContent = stats.averageSpeed != null ? stats.averageSpeed : '—';
    insightTopSpeed.textContent = stats.topSpeed != null ? stats.topSpeed : '—';
    insightThrottle.textContent = stats.fullThrottlePct != null ? `${stats.fullThrottlePct}%` : '—';
    insightMaxGear.textContent = stats.maxGear != null ? stats.maxGear : '—';
    insightBrakingZones.textContent = stats.brakingZones != null ? stats.brakingZones : '—';

    speedChartSub.textContent = `Speed across ${lapRef} (${fastestLap.lapTimeFormatted || ''})`;

    renderSectorAnalysis(fastestLap, sectors);
    buildSpeedChart(telemetry.speed, telemetry.gear, lapProgress, selectedDriver);
    buildThrottleBrakeChart(telemetry.throttle, telemetry.brake, lapProgress);

    showState('data');
  }

  async function loadTelemetry(sessionKey, driverNumber, driverLabel) {
    showState('loading');
    try {
      const url = `/telemetry/api/telemetry?session_key=${sessionKey}&driver_number=${driverNumber}`;
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      const json = await res.json().catch(() => ({}));

      if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
      renderTelemetry(json, sessionKey, driverLabel);
    } catch (err) {
      stateErrorMsg.textContent = err.message || 'Something went wrong.';
      showState('error');
    }
  }

  async function loadDrivers(sessionKey) {
    driverLoading.hidden = false;
    driverError.hidden   = true;
    driverSelect.hidden  = true;
    driverSection.hidden = false;

    showState('prompt');

    try {
      const res = await fetch(`/telemetry/api/drivers?session_key=${sessionKey}`, {
        headers: { Accept: 'application/json' },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);

      const drivers = Array.isArray(json.drivers) ? json.drivers : [];
      driverInfoMap.clear();

      driverSelect.innerHTML = '<option value="">— Select a driver —</option>';
      drivers.forEach((d) => {
        driverInfoMap.set(String(d.driverNumber), d);
        const opt = document.createElement('option');
        opt.value = d.driverNumber;
        opt.textContent = `#${d.driverNumber} ${d.fullName} \u00B7 ${d.teamName}`;
        driverSelect.appendChild(opt);
      });

      driverLoading.hidden = true;
      driverSelect.hidden  = false;
    } catch (err) {
      driverLoading.hidden    = true;
      driverError.textContent = err.message || 'Could not load drivers.';
      driverError.hidden      = false;
    }
  }

  if (weekendSelect) {
    weekendSelect.addEventListener('change', function () {
      const meetingKey = this.value;

      if (sessionSelect) sessionSelect.value = '';
      resetDriverSelect();

      if (!meetingKey) {
        sessionSection.hidden = true;
        showState('prompt');
        return;
      }

      populateSessionSelect(meetingKey);
      showState('prompt');
    });
  }

  if (sessionSelect) {
    sessionSelect.addEventListener('change', function () {
      const sessionKey = this.value;
      resetDriverSelect();

      if (!sessionKey) {
        showState('prompt');
        return;
      }

      loadDrivers(sessionKey);
    });
  }

  if (driverSelect) {
    driverSelect.addEventListener('change', function () {
      const driverNumber = this.value;
      const sessionKey   = sessionSelect ? sessionSelect.value : '';
      if (!driverNumber || !sessionKey) return;

      selectedDriver = driverInfoMap.get(String(driverNumber)) || null;
      const selectedOpt = this.options[this.selectedIndex];
      const driverLabel = selectedOpt ? selectedOpt.textContent : `Driver #${driverNumber}`;
      loadTelemetry(sessionKey, driverNumber, driverLabel);
    });
  }

  if (retryBtn) {
    retryBtn.addEventListener('click', function () {
      const sessionKey   = sessionSelect ? sessionSelect.value : '';
      const driverNumber = driverSelect ? driverSelect.value : '';
      if (!sessionKey || !driverNumber) { showState('prompt'); return; }

      selectedDriver = driverInfoMap.get(String(driverNumber)) || null;
      const selectedOpt = driverSelect.options[driverSelect.selectedIndex];
      const driverLabel = selectedOpt ? selectedOpt.textContent : `Driver #${driverNumber}`;
      loadTelemetry(sessionKey, driverNumber, driverLabel);
    });
  }

  showState('prompt');
}());
