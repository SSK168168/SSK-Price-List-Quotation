import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearPushServerUrlOverride,
  doesVapidKeyMatch,
  getPushApiBaseUrl,
  normalizePushServerUrl,
  PUSH_SERVER_URL_STORAGE_KEY,
  savePushServerUrlOverride,
  syncPushServerUrlFromSync,
  uint8ArrayToUrlBase64,
  urlBase64ToUint8Array,
} from './pushClient.ts';

test('urlBase64ToUint8Array and uint8ArrayToUrlBase64 round-trip cleanly', () => {
  const sampleKey =
    'BDyXwFDOBNNFd_yiY7V9EI_zQD8NA65ZsH-5sta42bijKIGBI_QcGDz10BRdYjo_bvY-lR9CbIIu2oh7MP6jxdo';
  const bytes = urlBase64ToUint8Array(sampleKey);
  assert.equal(uint8ArrayToUrlBase64(bytes), sampleKey);
});

test('doesVapidKeyMatch detects matching and rotated VAPID public keys', () => {
  const keyA =
    'BDyXwFDOBNNFd_yiY7V9EI_zQD8NA65ZsH-5sta42bijKIGBI_QcGDz10BRdYjo_bvY-lR9CbIIu2oh7MP6jxdo';
  const keyB =
    'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';
  const bytesA = urlBase64ToUint8Array(keyA);

  assert.equal(doesVapidKeyMatch(bytesA.buffer, keyA), true);
  assert.equal(doesVapidKeyMatch(bytesA.buffer, `${keyA}=`), true);
  assert.equal(doesVapidKeyMatch(bytesA.buffer, keyB), false);
  assert.equal(doesVapidKeyMatch(null, keyA), false);
});

test('normalizePushServerUrl validates HTTPS origins and rejects GAS, Supabase, or insecure hosts', () => {
  assert.equal(
    normalizePushServerUrl('https://ssk-push.onrender.com/api/push'),
    'https://ssk-push.onrender.com'
  );
  assert.equal(normalizePushServerUrl('http://localhost:3000/'), 'http://localhost:3000');
  assert.equal(
    normalizePushServerUrl('https://script.google.com/macros/s/AKfycb123/exec'),
    null
  );
  assert.equal(normalizePushServerUrl('https://trbocucwmaxlrgqzcslf.supabase.co'), null);
  assert.equal(normalizePushServerUrl('https://example.supabase.in'), null);
  assert.equal(normalizePushServerUrl('https://abc.googleusercontent.com'), null);
  assert.equal(normalizePushServerUrl('http://example.com'), null);
  assert.equal(normalizePushServerUrl(''), null);
});

test('getPushApiBaseUrl and syncPushServerUrlFromSync auto-purge invalid Supabase URL from localStorage', () => {
  const prevWindow = (globalThis as unknown as { window?: unknown }).window;
  const storage = new Map<string, string>();
  storage.set(PUSH_SERVER_URL_STORAGE_KEY, 'https://trbocucwmaxlrgqzcslf.supabase.co');
  (globalThis as unknown as { window: unknown }).window = {
    localStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storage.set(k, v);
      },
      removeItem: (k: string) => {
        storage.delete(k);
      },
    },
  };
  try {
    assert.equal(getPushApiBaseUrl(), '');
    assert.equal(storage.has(PUSH_SERVER_URL_STORAGE_KEY), false);

    storage.set(PUSH_SERVER_URL_STORAGE_KEY, 'https://trbocucwmaxlrgqzcslf.supabase.co');
    assert.equal(syncPushServerUrlFromSync('https://trbocucwmaxlrgqzcslf.supabase.co'), true);
    assert.equal(storage.has(PUSH_SERVER_URL_STORAGE_KEY), false);

    assert.equal(savePushServerUrlOverride('https://trbocucwmaxlrgqzcslf.supabase.co').ok, false);
    const saved = savePushServerUrlOverride('https://my-push.onrender.com/api/push');
    assert.equal(saved.ok, true);
    assert.equal(saved.origin, 'https://my-push.onrender.com');
    assert.equal(getPushApiBaseUrl(), 'https://my-push.onrender.com');
    clearPushServerUrlOverride();
    assert.equal(getPushApiBaseUrl(), '');
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as unknown as { window?: unknown }).window;
    } else {
      (globalThis as unknown as { window: unknown }).window = prevWindow;
    }
  }
});
