import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractGoogleDriveFileId,
  getGoogleDriveViewUrl,
  isGoogleDriveImageUrl,
  MAX_BACKORDER_IMAGES,
  MAX_IMAGE_DATA_URL_LENGTH,
  mergeBackordersPreservingOmittedImages,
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

test('sanitizeBackorderImages allows unlimited valid images while enforcing data URL length cap', () => {
  const oversized = `data:image/jpeg;base64,${'A'.repeat(MAX_IMAGE_DATA_URL_LENGTH)}`;
  const validList = Array.from(
    { length: 25 },
    (_, i) => `https://example.com/img-${i}.jpg`
  );
  const result = sanitizeBackorderImages([oversized, ...validList]);
  assert.equal(result.length, 25);
  assert.equal(result[0], 'https://example.com/img-0.jpg');
  assert.equal(result[24], 'https://example.com/img-24.jpg');
});

test('sanitizeBackorderImages returns empty array for non-array input', () => {
  assert.deepEqual(sanitizeBackorderImages(null), []);
  assert.deepEqual(sanitizeBackorderImages(undefined), []);
  assert.deepEqual(sanitizeBackorderImages('https://example.com/a.jpg'), []);
});

test('Google Drive URL helpers extract file IDs and format view links', () => {
  const thumbUrl = 'https://drive.google.com/thumbnail?id=1AbCdEfGhIjKlMnOpQrSt&sz=w1600';
  const viewUrl = 'https://drive.google.com/file/d/1ZzYyXxWwVvUuTtSsRrQq/view?usp=sharing';
  const nonDrive = 'https://example.com/photo.jpg?id=1234567890abcdef';

  assert.equal(extractGoogleDriveFileId(thumbUrl), '1AbCdEfGhIjKlMnOpQrSt');
  assert.equal(extractGoogleDriveFileId(viewUrl), '1ZzYyXxWwVvUuTtSsRrQq');
  assert.equal(extractGoogleDriveFileId(nonDrive), null);

  assert.equal(isGoogleDriveImageUrl(thumbUrl), true);
  assert.equal(isGoogleDriveImageUrl(nonDrive), false);
  assert.equal(
    getGoogleDriveViewUrl(thumbUrl),
    'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrSt/view'
  );
  assert.equal(getGoogleDriveViewUrl(nonDrive), nonDrive);
});

test('mergeBackordersPreservingOmittedImages preserves local images only when omitted and respects explicit empty arrays', () => {
  const existing = [
    { id: 'BO-1', images: ['https://drive.google.com/thumbnail?id=1AbCdEfGhIjKlMnOp&sz=w1600'] },
    { id: 'BO-2', images: ['https://drive.google.com/thumbnail?id=2AbCdEfGhIjKlMnOp&sz=w1600'] },
  ];
  const incoming: Array<{ id: string; images?: string[] }> = [
    { id: 'BO-1' }, // omitted -> preserve
    { id: 'BO-2', images: [] }, // explicit clear -> clear
  ];
  const merged = mergeBackordersPreservingOmittedImages(existing, incoming);
  assert.deepEqual(merged[0].images, existing[0].images);
  assert.deepEqual(merged[1].images, []);
});

