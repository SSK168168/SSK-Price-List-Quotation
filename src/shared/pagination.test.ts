import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PAGE_SIZE, paginateItems } from './pagination.ts';

test('paginateItems handles empty arrays cleanly', () => {
  const res = paginateItems([], 3);
  assert.equal(res.pageSize, DEFAULT_PAGE_SIZE);
  assert.equal(res.totalItems, 0);
  assert.equal(res.totalPages, 1);
  assert.equal(res.safePage, 1);
  assert.equal(res.startItem, 0);
  assert.equal(res.endItem, 0);
  assert.deepEqual(res.pageItems, []);
});

test('paginateItems keeps single page when total items <= 25', () => {
  const items = Array.from({ length: 25 }, (_, i) => i + 1);
  const res = paginateItems(items, 1);
  assert.equal(res.totalPages, 1);
  assert.equal(res.safePage, 1);
  assert.equal(res.startItem, 1);
  assert.equal(res.endItem, 25);
  assert.equal(res.pageItems.length, 25);
  assert.equal(res.pageItems[0], 1);
  assert.equal(res.pageItems[24], 25);
});

test('paginateItems splits automatically into 2 pages when items > 25', () => {
  const items = Array.from({ length: 26 }, (_, i) => i + 1);
  const p1 = paginateItems(items, 1);
  assert.equal(p1.totalPages, 2);
  assert.equal(p1.startItem, 1);
  assert.equal(p1.endItem, 25);
  assert.equal(p1.pageItems.length, 25);

  const p2 = paginateItems(items, 2);
  assert.equal(p2.totalPages, 2);
  assert.equal(p2.safePage, 2);
  assert.equal(p2.startItem, 26);
  assert.equal(p2.endItem, 26);
  assert.deepEqual(p2.pageItems, [26]);
});

test('paginateItems clamps out-of-range and invalid page numbers', () => {
  const items = Array.from({ length: 60 }, (_, i) => i + 1);
  const clampedHigh = paginateItems(items, 999);
  assert.equal(clampedHigh.totalPages, 3);
  assert.equal(clampedHigh.safePage, 3);
  assert.equal(clampedHigh.startItem, 51);
  assert.equal(clampedHigh.endItem, 60);
  assert.equal(clampedHigh.pageItems.length, 10);

  const clampedLow = paginateItems(items, -5);
  assert.equal(clampedLow.safePage, 1);
  assert.equal(clampedLow.startItem, 1);
  assert.equal(clampedLow.endItem, 25);

  const clampedNaN = paginateItems(items, Number.NaN);
  assert.equal(clampedNaN.safePage, 1);
});

test('paginateItems handles 1,000+ items accurately across pages', () => {
  const items = Array.from({ length: 1253 }, (_, i) => `item-${i + 1}`);
  const first = paginateItems(items, 1);
  assert.equal(first.totalItems, 1253);
  assert.equal(first.totalPages, 51);
  assert.equal(first.startItem, 1);
  assert.equal(first.endItem, 25);

  const middle = paginateItems(items, 41);
  assert.equal(middle.safePage, 41);
  assert.equal(middle.startItem, 1001);
  assert.equal(middle.endItem, 1025);
  assert.equal(middle.pageItems[0], 'item-1001');
  assert.equal(middle.pageItems[24], 'item-1025');

  const last = paginateItems(items, 51);
  assert.equal(last.safePage, 51);
  assert.equal(last.startItem, 1251);
  assert.equal(last.endItem, 1253);
  assert.deepEqual(last.pageItems, ['item-1251', 'item-1252', 'item-1253']);
});
