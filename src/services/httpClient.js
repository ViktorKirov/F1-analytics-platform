'use strict';

const logger = require('../utils/logger');

class HttpError extends Error {
  constructor(message, status = 502, details = null) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.details = details;
  }
}

/* Rate limiting */
const MIN_REQUEST_INTERVAL_MS = 400; // stay under OpenF1's 3 req/s (shared Render IP)
let lastSlotAt = 0;
let slotChain = Promise.resolve();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function resetRateLimiterForTests() {
  lastSlotAt = 0;
  slotChain = Promise.resolve();
}

function acquireSlot() {
  slotChain = slotChain
    .then(async () => {
      const wait = Math.max(0, lastSlotAt + MIN_REQUEST_INTERVAL_MS - Date.now());
      if (wait > 0) await sleep(wait);
      lastSlotAt = Date.now();
    })
    .catch(() => {});
  return slotChain;
}

async function getJson(url, { timeout = 10000, retriesOn429 = 4 } = {}) {
  await acquireSlot();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    logger.info(`HTTP GET ${url}`);
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });

    if (response.status === 429 && retriesOn429 > 0) {
      const attempt = 5 - retriesOn429;
      const backoffMs = Math.min(1000 * (2 ** attempt), 8000);
      logger.warn(`Rate limited (429) on ${url}; retry in ${backoffMs}ms (${retriesOn429} left)`);
      clearTimeout(timer);
      await sleep(backoffMs);
      return getJson(url, { timeout, retriesOn429: retriesOn429 - 1 });
    }

    if (!response.ok) {
      throw new HttpError(
        `Upstream request failed with status ${response.status}`,
        response.status >= 500 ? 502 : response.status,
        { url }
      );
    }

    return await response.json();
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new HttpError(`Upstream request timed out after ${timeout}ms`, 504, { url });
    }
    if (error instanceof HttpError) {
      throw error;
    }
    throw new HttpError(`Upstream request error: ${error.message}`, 502, { url });
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { getJson, HttpError, resetRateLimiterForTests };
