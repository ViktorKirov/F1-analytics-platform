'use strict';

(function () {
  const el = document.getElementById('raceCountdown');
  if (!el || !el.dataset.target) return;

  const target = new Date(el.dataset.target).getTime();
  if (Number.isNaN(target)) return;

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function update() {
    const diff = target - Date.now();
    if (diff <= 0) {
      el.textContent = 'Race weekend underway';
      return;
    }

    const days = Math.floor(diff / 86400000);
    const hours = Math.floor((diff % 86400000) / 3600000);
    const mins = Math.floor((diff % 3600000) / 60000);
    const secs = Math.floor((diff % 60000) / 1000);

    el.textContent = days > 0
      ? `${days}d ${pad(hours)}h ${pad(mins)}m ${pad(secs)}s`
      : `${pad(hours)}h ${pad(mins)}m ${pad(secs)}s`;
  }

  update();
  setInterval(update, 1000);
}());
