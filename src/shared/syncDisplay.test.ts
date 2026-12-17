import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSyncStatusDisplay,
  formatLastUpdatedDateTime,
  formatLastUpdatedTime,
} from './syncDisplay';

test('formatLastUpdatedTime handles null and invalid timestamps cleanly', () => {
  assert.equal(formatLastUpdatedTime(null), '--:--:--');
  assert.equal(formatLastUpdatedTime('not-a-date'), '--:--:--');
  assert.equal(formatLastUpdatedDateTime(null), 'ยังไม่มีข้อมูลการซิงค์');
});

test('formatLastUpdatedTime formats valid ISO timestamp as HH:mm:ss in Thai and AM./PM. in English', () => {
  const formattedTh = formatLastUpdatedTime('2026-12-09T14:05:09.000Z');
  assert.match(formattedTh, /^\d{2}:\d{2}:\d{2}$/);

  const formattedEn = formatLastUpdatedTime('2026-12-09T14:05:09.000Z', 'en');
  assert.match(formattedEn, /^\d{2}:\d{2}:\d{2}\s(AM|PM)\.$/);

  const formattedDateTimeEn = formatLastUpdatedDateTime('2026-12-09T14:05:09.000Z', 'en');
  assert.match(formattedDateTimeEn, /\s(AM|PM)\.$/);
});

test('buildSyncStatusDisplay reports syncing, offline, and active sync details', () => {
  const baseCounts = { products: 11767, customers: 12, quotations: 5 };

  const syncingState = buildSyncStatusDisplay({
    lastSyncedAt: '2026-12-09T14:05:09.000Z',
    wsConnected: true,
    syncing: true,
    sheetsSyncing: false,
    sheetsConfig: null,
    counts: baseCounts,
  });
  assert.equal(syncingState.shortInfo, 'กำลังซิงค์ข้อมูล...');

  const offlineState = buildSyncStatusDisplay({
    lastSyncedAt: '2026-12-09T14:05:09.000Z',
    wsConnected: false,
    syncing: false,
    sheetsSyncing: false,
    sheetsConfig: null,
    counts: baseCounts,
  });
  assert.match(offlineState.shortInfo, /ออฟไลน์/);
  assert.match(offlineState.detailSummary, /11,767/);

  const normalState = buildSyncStatusDisplay({
    lastSyncedAt: '2026-12-09T14:05:09.000Z',
    wsConnected: true,
    syncing: false,
    sheetsSyncing: false,
    sheetsConfig: {
      spreadsheetId: 'abc',
      spreadsheetTitle: 'SSK',
      spreadsheetUrl: 'https://docs.google.com',
      tabMapping: {
        products: 'รายการสินค้า',
        quotations: 'ประวัติใบเสนอราคา',
        customers: 'ลูกค้า',
        users: 'USERS',
      },
      availableTabs: [],
      autoSyncEnabled: true,
      lastSyncedAt: '2026-12-09T14:10:00.000Z',
      lastSyncDirection: 'sheets-to-app',
      lastSyncSummary: 'ดึงข้อมูลจากสเปรดชีตแล้ว',
      lastError: null,
    },
    counts: baseCounts,
  });
  assert.equal(normalState.directionLabel, 'สเปรดชีต → ระบบ');
  assert.match(normalState.detailSummary, /ดึงข้อมูลจากสเปรดชีตแล้ว/);

  const englishState = buildSyncStatusDisplay({
    lastSyncedAt: '2026-12-09T14:05:09.000Z',
    wsConnected: true,
    syncing: false,
    sheetsSyncing: false,
    sheetsConfig: null,
    counts: baseCounts,
    lang: 'en',
  });
  assert.equal(englishState.directionLabel, 'Central Database');
  assert.match(englishState.shortInfo, /Up to date \(11,767 products\)/);
  assert.equal(formatLastUpdatedDateTime(null, 'en'), 'Not yet synced');
});
