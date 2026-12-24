import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampGuidePageIndex,
  filterGuideChaptersByQuery,
  getVisibleGuideChapters,
} from './guideContent.ts';

test('getVisibleGuideChapters filters chapters and steps strictly by role', () => {
  const userChapters = getVisibleGuideChapters('Sale');
  const adminChapters = getVisibleGuideChapters('Admin');
  const superAdminChapters = getVisibleGuideChapters('Super Admin');

  // Users must NOT see Backorder Entry or User Management chapters
  assert.equal(
    userChapters.some((c) => c.id === 'backorder-entry'),
    false
  );
  assert.equal(
    userChapters.some((c) => c.id === 'users'),
    false
  );
  // Users must NOT see Admin-only steps inside shared chapters
  const userProducts = userChapters.find((c) => c.id === 'products');
  assert.equal(
    userProducts?.steps.some((s) => s.id === 'products-manage'),
    false
  );
  const userBackorderRecords = userChapters.find((c) => c.id === 'backorder-records');
  assert.equal(
    userBackorderRecords?.steps.some((s) => s.id === 'bo-rec-images'),
    false
  );
  assert.equal(userBackorderRecords?.notes?.length, 1);
  assert.equal(
    userChapters.find((c) => c.id === 'quotation')?.steps.some((s) => s.id === 'quote-smart-price'),
    false
  );

  // Admin MUST see Backorder Entry, image upload step, & smart customer price memory; MUST NOT see User Management
  assert.equal(
    adminChapters.some((c) => c.id === 'backorder-entry'),
    true
  );
  assert.equal(
    adminChapters.some((c) => c.id === 'users'),
    false
  );
  assert.equal(
    adminChapters
      .find((c) => c.id === 'backorder-records')
      ?.steps.some((s) => s.id === 'bo-rec-images'),
    true
  );
  assert.equal(
    adminChapters
      .find((c) => c.id === 'quotation')
      ?.steps.some((s) => s.id === 'quote-smart-price'),
    true
  );
  assert.equal(
    adminChapters.find((c) => c.id === 'backorder-records')?.notes?.length ?? 0,
    0
  );

  // Super Admin sees all chapters including User Management
  assert.equal(
    superAdminChapters.some((c) => c.id === 'users'),
    true
  );
  assert.ok(superAdminChapters.length > adminChapters.length);
  assert.ok(adminChapters.length > userChapters.length);
});

test('filterGuideChaptersByQuery finds matching chapters in both Thai and English', () => {
  const adminChapters = getVisibleGuideChapters('Admin');
  const thaiMatch = filterGuideChaptersByQuery(adminChapters, 'รูปภาพค้างส่ง', 'th');
  assert.ok(thaiMatch.some((c) => c.id === 'backorder-records'));

  const englishMatch = filterGuideChaptersByQuery(adminChapters, '7% VAT', 'en');
  assert.ok(englishMatch.some((c) => c.id === 'quotation'));

  const emptyQuery = filterGuideChaptersByQuery(adminChapters, '   ', 'th');
  assert.equal(emptyQuery.length, adminChapters.length);
});

test('clampGuidePageIndex clamps out-of-range page numbers safely', () => {
  assert.equal(clampGuidePageIndex(-5, 10), 0);
  assert.equal(clampGuidePageIndex(2.8, 10), 2);
  assert.equal(clampGuidePageIndex(99, 10), 9);
  assert.equal(clampGuidePageIndex(1, 0), 0);
});

test('rebuilt manual includes promo-rules chapter and searches inside reference and permission tables', () => {
  const saleChapters = getVisibleGuideChapters('Sale');
  assert.equal(saleChapters.some((c) => c.id === 'promo-rules'), true);

  const packMatch = filterGuideChaptersByQuery(saleChapters, 'ขายยกกล่อง 50 อัน', 'th');
  assert.ok(packMatch.some((c) => c.id === 'promo-rules'));

  const shortcutMatch = filterGuideChaptersByQuery(saleChapters, 'Ctrl + K', 'en');
  assert.ok(shortcutMatch.some((c) => c.id === 'mobile-tips'));

  const internalNoteMatch = filterGuideChaptersByQuery(saleChapters, 'หมายเหตุภายใน', 'th');
  assert.ok(internalNoteMatch.some((c) => c.id === 'quotation'));
  assert.ok(internalNoteMatch.some((c) => c.id === 'overview'));
});

