import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_BACKORDER_IMAGES,
  MAX_IMAGE_DATA_URL_LENGTH,
  sanitizeBackorderImages,
} from './imageUpload.ts';

test('sanitizeBackorderImages accepts valid image data URLs and http(s) URLs, rejects invalid entries', () => {
  const validData = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  const validPng = 'data:image/png;base64,iVBORw0KGgo=';
  const validHttp = 'https://example.com/photo.jpg';
  const result = sanitizeBackorderImages([
    validData,
    'javascript:alert(1)',
    'data:text/html;base64,PHNjcmlwdD4=',
    validPng,
    validData, // duplicate
    '',
    123,
    validHttp,
  ]);
  assert.deepEqual(result, [validData, validPng, validHttp]);
});

test('sanitizeBackorderImages enforces max count and data URL length cap', () => {
  const oversized = `data:image/jpeg;base64,${'A'.repeat(MAX_IMAGE_DATA_URL_LENGTH)}`;
  const validList = Array.from(
    { length: MAX_BACKORDER_IMAGES + 3 },
    (_, i) => `https://example.com/img-${i}.jpg`
  );
  const result = sanitizeBackorderImages([oversized, ...validList]);
  assert.equal(result.length, MAX_BACKORDER_IMAGES);
  assert.equal(result[0], 'https://example.com/img-0.jpg');
});

test('sanitizeBackorderImages returns empty array for non-array input', () => {
  assert.deepEqual(sanitizeBackorderImages(null), []);
  assert.deepEqual(sanitizeBackorderImages(undefined), []);
  assert.deepEqual(sanitizeBackorderImages('https://example.com/a.jpg'), []);
});
