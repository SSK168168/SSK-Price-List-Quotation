import assert from 'node:assert/strict';
import test from 'node:test';
import {
  doesVapidKeyMatch,
  normalizePushServerUrl,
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

test('normalizePushServerUrl validates HTTPS origins and rejects GAS or insecure hosts', () => {
  assert.equal(
    normalizePushServerUrl('https://ssk-push.onrender.com/api/push'),
    'https://ssk-push.onrender.com'
  );
  assert.equal(normalizePushServerUrl('http://localhost:3000/'), 'http://localhost:3000');
  assert.equal(
    normalizePushServerUrl('https://script.google.com/macros/s/AKfycb123/exec'),
    null
  );
  assert.equal(normalizePushServerUrl('http://example.com'), null);
  assert.equal(normalizePushServerUrl(''), null);
});
