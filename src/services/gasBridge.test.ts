import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_GAS_WEB_APP_URL } from '../shared/defaultGasConfig';
import {
  extractGasBridgeResult,
  getRemoteGasUrl,
  invokeGasDispatch,
  invokeRemoteGasDispatch,
  isGasRuntime,
  parseGasRequestBody,
  testRemoteGasConnection,
  type GasApiRunner,
  type GasRpcRequest,
} from './gasBridge';

test('isGasRuntime detects browser vs Apps Script host correctly', () => {
  assert.equal(isGasRuntime(undefined), false);
  assert.equal(isGasRuntime({}), false);
  assert.equal(
    isGasRuntime({
      google: {
        script: {
          run: {
            withSuccessHandler() {
              return this;
            },
            withFailureHandler() {
              return this;
            },
          },
        },
      },
    }),
    true
  );
});

test('parseGasRequestBody parses JSON strings and ignores empty payloads', () => {
  assert.equal(parseGasRequestBody(undefined), null);
  assert.equal(parseGasRequestBody(''), null);
  assert.deepEqual(parseGasRequestBody('{"username":"user1"}'), {
    username: 'user1',
  });
});

test('extractGasBridgeResult handles success, conflict, and RBAC errors cleanly', () => {
  const ok = extractGasBridgeResult<{ success: boolean; quoteNumber: string }>({
    success: true,
    quoteNumber: 'QT6912001',
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.data.quoteNumber, 'QT6912001');
  }

  const conflict = extractGasBridgeResult(
    JSON.stringify({
      success: false,
      status: 409,
      conflict: true,
      nextQuoteNumber: 'QT6912002',
      message: 'เลขซ้ำ',
    })
  );
  assert.equal(conflict.ok, false);
  if (!conflict.ok) {
    assert.equal(conflict.error.status, 409);
    assert.equal(conflict.error.conflict, true);
    assert.equal(conflict.error.nextQuoteNumber, 'QT6912002');
  }

  const forbidden = extractGasBridgeResult({
    success: false,
    status: 403,
    message: 'Forbidden',
  });
  assert.equal(forbidden.ok, false);
  if (!forbidden.ok) {
    assert.equal(forbidden.error.status, 403);
    assert.equal(forbidden.error.message, 'Forbidden');
  }
});

test('invokeGasDispatch sends request via google.script.run chain', async () => {
  let received: GasRpcRequest | null = null;
  let successCb: ((val: unknown) => void) | null = null;
  const mockRunner: GasApiRunner = {
    withSuccessHandler(cb) {
      successCb = cb;
      return mockRunner;
    },
    withFailureHandler() {
      return mockRunner;
    },
    gasApiDispatch(req) {
      received = req;
      successCb?.({ success: true, status: 200 });
    },
  };

  const out = await invokeGasDispatch(
    {
      method: 'POST',
      path: '/api/quotations',
      body: { quoteNumber: 'QT6912001' },
      username: 'user1',
    },
    { google: { script: { run: mockRunner } } }
  );

  assert.deepEqual(received, {
    method: 'POST',
    path: '/api/quotations',
    body: { quoteNumber: 'QT6912001' },
    username: 'user1',
  });
  assert.deepEqual(out, { success: true, status: 200 });
});

test('invokeRemoteGasDispatch sends text/plain CORS-simple POST and flags HTML auth redirects', async () => {
  let capturedUrl = '';
  let capturedInit: RequestInit | undefined;

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedInit = init;
    return {
      text: async () => JSON.stringify({ success: true, status: 200, mode: 'gas' }),
    } as Response;
  }) as typeof fetch;

  const ok = await testRemoteGasConnection(
    'https://script.google.com/macros/s/AKfycbRemote/exec?foo=1',
    mockFetch
  );
  assert.equal(ok, true);
  assert.equal(capturedUrl, 'https://script.google.com/macros/s/AKfycbRemote/exec');
  assert.equal(capturedInit?.method, 'POST');
  assert.deepEqual(capturedInit?.headers, {
    'Content-Type': 'text/plain;charset=utf-8',
  });

  const htmlFetch = (async () => ({
    text: async () => '<!DOCTYPE html><html><title>Sign in</title></html>',
  })) as unknown as typeof fetch;

  await assert.rejects(
    () =>
      invokeRemoteGasDispatch(
        'https://script.google.com/macros/s/AKfycbRemote/exec',
        { method: 'GET', path: '/api/health', body: null, username: '' },
        htmlFetch
      ),
    /Anyone/
  );
});

import { REMOTE_GAS_URL_STORAGE_KEY } from '../shared/gasRemoteHelpers';
import { syncRemoteGasUrlFromWindowSearch } from './gasBridge';

test('getRemoteGasUrl falls back to embedded DEFAULT_GAS_WEB_APP_URL in Node/SSR environment cleanly', () => {
  assert.equal(getRemoteGasUrl(), DEFAULT_GAS_WEB_APP_URL || null);
});

test('getRemoteGasUrl prefers stored URL in localStorage over default URL in browser environment', () => {
  const customUrl = 'https://script.google.com/macros/s/AKfycbCustomUserDeployed/exec';
  const fakeStore: Record<string, string> = {
    [REMOTE_GAS_URL_STORAGE_KEY]: customUrl,
  };
  const fakeWindow = {
    location: { href: 'https://app.vercel.app', search: '' },
    localStorage: {
      getItem: (key: string) => fakeStore[key] || null,
      setItem: (key: string, val: string) => {
        fakeStore[key] = val;
      },
      removeItem: (key: string) => {
        delete fakeStore[key];
      },
    },
    history: { replaceState: () => {} },
  };

  (globalThis as unknown as { window: typeof fakeWindow }).window = fakeWindow;
  try {
    assert.equal(getRemoteGasUrl(), customUrl);
  } finally {
    delete (globalThis as unknown as { window?: unknown }).window;
  }
});

test('syncRemoteGasUrlFromWindowSearch ignores query-param endpoint hijacking and strips query params', () => {
  const fakeStore: Record<string, string> = {};
  let replacedUrl = '';
  const fakeWindow = {
    location: {
      href: 'https://app.vercel.app/?gas=https%3A%2F%2Fscript.google.com%2Fmacros%2Fs%2FAKfycbyEvilFake123456%2Fexec&keep=1',
      search: '?gas=https%3A%2F%2Fscript.google.com%2Fmacros%2Fs%2FAKfycbyEvilFake123456%2Fexec&keep=1',
    },
    localStorage: {
      getItem: (key: string) => fakeStore[key] || null,
      setItem: (key: string, val: string) => {
        fakeStore[key] = val;
      },
      removeItem: (key: string) => {
        delete fakeStore[key];
      },
    },
    history: {
      replaceState: (_state: unknown, _title: string, url: string) => {
        replacedUrl = url;
      },
    },
  };

  (globalThis as unknown as { window: typeof fakeWindow }).window = fakeWindow;
  try {
    assert.equal(syncRemoteGasUrlFromWindowSearch(), null);
    assert.equal(fakeStore[REMOTE_GAS_URL_STORAGE_KEY], undefined);
    assert.equal(replacedUrl.includes('gas='), false);
    assert.equal(replacedUrl.includes('keep=1'), true);
    assert.equal(getRemoteGasUrl(), DEFAULT_GAS_WEB_APP_URL || null);
  } finally {
    delete (globalThis as unknown as { window?: unknown }).window;
  }
});


