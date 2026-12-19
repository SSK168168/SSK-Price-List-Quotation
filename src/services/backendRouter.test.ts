import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_GAS_WEB_APP_URL } from '../shared/defaultGasConfig';
import { REMOTE_GAS_URL_STORAGE_KEY } from '../shared/gasRemoteHelpers';
import {
  hasCustomGasOverride,
  isExpressApiActive,
  markExpressBackendUnavailable,
  probeExpressBackend,
  resetExpressProbeForTest,
  shouldUseGasTransport,
} from './backendRouter';

test('hasCustomGasOverride ignores embedded default GAS URL and detects custom user URL', () => {
  const sameAsDefault = {
    getItem: (key: string) =>
      key === REMOTE_GAS_URL_STORAGE_KEY ? DEFAULT_GAS_WEB_APP_URL : null,
  };
  assert.equal(hasCustomGasOverride(sameAsDefault), false);

  const customStorage = {
    getItem: (key: string) =>
      key === REMOTE_GAS_URL_STORAGE_KEY
        ? 'https://script.google.com/macros/s/AKfycbUserCustom123/exec'
        : null,
  };
  assert.equal(hasCustomGasOverride(customStorage), true);
});

test('probeExpressBackend accepts { status: ok, backend: express } and rejects HTML SPA fallbacks', async () => {
  resetExpressProbeForTest();

  const expressFetch = (async () =>
    ({
      ok: true,
      text: async () => JSON.stringify({ status: 'ok', backend: 'express' }),
    }) as Response) as unknown as typeof fetch;

  const ok = await probeExpressBackend(expressFetch, 'https://example-cloudrun.app');
  assert.equal(ok, true);
  assert.equal(isExpressApiActive(), true);
  assert.equal(shouldUseGasTransport(), false);

  // Static hosts returning SPA index.html on /api/health must fall back to GAS transport
  const htmlFetch = (async () =>
    ({
      ok: true,
      text: async () => '<!doctype html><html><body>SPA</body></html>',
    }) as Response) as unknown as typeof fetch;

  const notExpress = await probeExpressBackend(htmlFetch, 'https://app.vercel.app');
  assert.equal(notExpress, false);
  assert.equal(isExpressApiActive(), false);
  assert.equal(shouldUseGasTransport(), true);

  markExpressBackendUnavailable();
  assert.equal(isExpressApiActive(), false);
});
