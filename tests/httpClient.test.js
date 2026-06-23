'use strict';

const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { getJson, HttpError, resetRateLimiterForTests } = require('../src/services/httpClient');

let originalFetch;

beforeEach(() => {
  resetRateLimiterForTests();
  originalFetch = global.fetch;
});

afterEach(() => {
  global.fetch = originalFetch;
  resetRateLimiterForTests();
});

test('getJson returns parsed JSON on success', async () => {
  global.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ drivers: [{ driver_number: 1 }] }),
  });

  const data = await getJson('https://api.openf1.org/v1/drivers');
  assert.deepEqual(data, { drivers: [{ driver_number: 1 }] });
});

test('getJson throws HttpError on upstream 500', async () => {
  global.fetch = async () => ({
    ok: false,
    status: 500,
    json: async () => ({}),
  });

  await assert.rejects(
    () => getJson('https://api.openf1.org/v1/sessions'),
    (err) => err instanceof HttpError && err.status === 502,
  );
});

test('getJson throws HttpError 504 on timeout', async () => {
  global.fetch = async (_url, options) => new Promise((_resolve, reject) => {
    options.signal.addEventListener('abort', () => {
      const error = new Error('aborted');
      error.name = 'AbortError';
      reject(error);
    });
  });

  await assert.rejects(
    () => getJson('https://api.openf1.org/v1/laps', { timeout: 50 }),
    (err) => err instanceof HttpError && err.status === 504,
  );
});
