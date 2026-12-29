import assert from 'node:assert/strict';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import {
  compressJsonBufferCached,
  compressPreencodedJsonCached,
  shouldAcceptGzip,
} from './httpCompression.ts';

test('shouldAcceptGzip detects gzip in Accept-Encoding headers', () => {
  assert.equal(shouldAcceptGzip('gzip, deflate, br'), true);
  assert.equal(shouldAcceptGzip('br, GZIP'), true);
  assert.equal(shouldAcceptGzip('deflate'), false);
  assert.equal(shouldAcceptGzip(undefined), false);
});

test('compressJsonBufferCached produces valid gzip payload and reuses cache entry', async () => {
  const sample = {
    success: true,
    products: Array.from({ length: 200 }, (_, i) => ({
      id: `P-${i}`,
      name: `Product ${i}`,
      price: 100 + i,
    })),
  };
  const first = await compressJsonBufferCached(sample, 'test-key-1');
  const second = await compressJsonBufferCached(sample, 'test-key-1');
  assert.equal(first.gzipBuffer, second.gzipBuffer);
  const decoded = JSON.parse(gunzipSync(first.gzipBuffer).toString('utf8'));
  assert.equal(decoded.products.length, 200);
  assert.equal(decoded.products[5].id, 'P-5');
});

test('compressPreencodedJsonCached compresses spliced JSON strings and caches by key', async () => {
  const preencoded = '{"success":true,"onlineUsers":[{"username":"alice"}]}';
  const first = await compressPreencodedJsonCached(preencoded, 'preencoded-key-1');
  const second = await compressPreencodedJsonCached(preencoded, 'preencoded-key-1');
  assert.equal(first.gzipBuffer, second.gzipBuffer);
  const decoded = JSON.parse(gunzipSync(first.gzipBuffer).toString('utf8'));
  assert.equal(decoded.success, true);
  assert.equal(decoded.onlineUsers[0].username, 'alice');
});
