import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SUPABASE_PRODUCT_COLUMNS,
  buildRealtimeNotificationFromBroadcast,
  buildRealtimeNotificationFromDbChange,
  isValidSupabaseConfig,
  mapProductToSupabaseRow,
  mapSupabaseRowToProduct,
  shouldSkipSelfActor,
  shouldUseRealtimeChannelSend,
} from './supabaseRealtime';

test('SUPABASE_PRODUCT_COLUMNS avoids wildcard select(*)', () => {
  assert.equal(SUPABASE_PRODUCT_COLUMNS.includes('*'), false);
  assert.equal(SUPABASE_PRODUCT_COLUMNS.includes('name'), true);
  assert.equal(SUPABASE_PRODUCT_COLUMNS.includes('category'), true);
});

test('isValidSupabaseConfig rejects placeholders and accepts valid HTTPS project config', () => {
  assert.equal(
    isValidSupabaseConfig('https://YOUR_PROJECT_ID.supabase.co', 'YOUR_SUPABASE_ANON_KEY'),
    false
  );
  assert.equal(
    isValidSupabaseConfig('http://example.supabase.co', 'a'.repeat(40)),
    false
  );
  assert.equal(
    isValidSupabaseConfig('https://trbocucwmaxlrgqzcslf.supabase.co', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.validtoken'),
    true
  );
});

test('mapSupabaseRowToProduct and mapProductToSupabaseRow preserve all Price list fields', () => {
  const mapped = mapProductToSupabaseRow(
    {
      id: 'p-1',
      code: '01-02-0001',
      name: 'คีมล็อคปากตรง 10"',
      pkg: '12',
      unit: 'อัน',
      price: 250.5,
      discount: '10%',
      cashPercent: '3%',
      note: 'พร้อมส่ง',
      category: 'เครื่องมือช่าง',
    },
    'Admin'
  );
  assert.ok(mapped);
  assert.equal(mapped.cash_percent, '3%');
  assert.equal(mapped.updated_by, 'Admin');

  const roundTrip = mapSupabaseRowToProduct(mapped);
  assert.ok(roundTrip);
  assert.equal(roundTrip.id, 'p-1');
  assert.equal(roundTrip.code, '01-02-0001');
  assert.equal(roundTrip.price, 250.5);
  assert.equal(roundTrip.cashPercent, '3%');
  assert.equal(roundTrip.category, 'เครื่องมือช่าง');
});

test('buildRealtimeNotificationFromBroadcast produces valid notification for create/update/delete', () => {
  const n = buildRealtimeNotificationFromBroadcast({
    actionType: 'update',
    code: '01-01-0001',
    name: 'ประแจเลื่อน',
    sender: 'Google Sheets',
    timestamp: '2026-12-18T10:00:00.000Z',
  });
  assert.equal(n.action, 'updated');
  assert.equal(n.category, 'product');
  assert.equal(n.title, 'อัปเดตรายการสินค้า');
  assert.equal(n.message, '01-01-0001 - ประแจเลื่อน');
  assert.equal(n.actor, 'Google Sheets');
});

test('buildRealtimeNotificationFromDbChange handles INSERT, UPDATE, and DELETE events', () => {
  const ins = buildRealtimeNotificationFromDbChange({
    eventType: 'INSERT',
    new: { id: '100', code: 'A-100', name: 'น็อตสกรู', updated_by: 'Staff', updated_at: '2026-12-18T11:00:00Z' },
  });
  assert.ok(ins);
  assert.equal(ins.action, 'created');
  assert.equal(ins.message, 'A-100 - น็อตสกรู');

  const insWithPrice = buildRealtimeNotificationFromDbChange({
    eventType: 'INSERT',
    new: {
      id: '101',
      code: 'A-101',
      name: 'ประแจปากตาย',
      price: 185,
      updated_by: 'Google Sheets',
      updated_at: '2026-12-18T11:02:00Z',
    },
  });
  assert.ok(insWithPrice);
  assert.equal(insWithPrice.title, 'เพิ่มสินค้าใหม่จาก Google Sheets');
  assert.equal(insWithPrice.message, 'ประแจปากตาย (ราคา 185.00 บาท)');

  const updPrice = buildRealtimeNotificationFromDbChange(
    {
      eventType: 'UPDATE',
      new: {
        id: '101',
        code: 'A-101',
        name: 'ประแจปากตาย',
        price: 210,
        updated_by: 'Google Sheets',
        updated_at: '2026-12-18T11:04:00Z',
      },
    },
    { previousPrice: 185 }
  );
  assert.ok(updPrice);
  assert.equal(updPrice.title, 'แก้ไขราคาสินค้าใน Google Sheets');
  assert.equal(updPrice.message, 'ประแจปากตาย · ราคาใหม่ 210.00 บาท (เดิม 185.00 บาท)');

  const del = buildRealtimeNotificationFromDbChange({
    eventType: 'DELETE',
    old: { id: '100', code: 'A-100', name: 'น็อตสกรู', updated_by: 'Admin', updated_at: '2026-12-18T11:05:00Z' },
  });
  assert.ok(del);
  assert.equal(del.action, 'deleted');
});

test('shouldSkipSelfActor matches name or username case-insensitively', () => {
  assert.equal(shouldSkipSelfActor('Admin SSK', 'admin ssk', 'admin'), true);
  assert.equal(shouldSkipSelfActor('ADMIN', 'Somchai', 'admin'), true);
  assert.equal(shouldSkipSelfActor('Google Sheets', 'Somchai', 'admin'), false);
});

test('buildRealtimeNotificationFromBroadcast preserves category and targetId for all entities', () => {
  const quoteAlert = buildRealtimeNotificationFromBroadcast({
    category: 'quotation',
    actionType: 'create',
    targetId: 'QT-2026-009',
    title: 'สร้างใบเสนอราคาใหม่',
    body: 'QT-2026-009 - บริษัท ตัวอย่าง จำกัด',
    sender: 'Sales A',
    timestamp: '2026-12-18T12:00:00.000Z',
  });
  assert.equal(quoteAlert.category, 'quotation');
  assert.equal(quoteAlert.targetId, 'QT-2026-009');
  assert.equal(quoteAlert.action, 'created');
  assert.equal(quoteAlert.id.includes('quotation'), true);

  const backorderAlert = buildRealtimeNotificationFromBroadcast({
    category: 'backorder',
    actionType: 'update',
    targetId: 'BO-101',
    title: 'อัปเดตรายการค้างส่ง',
    body: 'BO-101',
    sender: 'Admin',
    timestamp: '2026-12-18T12:05:00.000Z',
  });
  assert.equal(backorderAlert.category, 'backorder');
  assert.equal(backorderAlert.targetId, 'BO-101');
  assert.equal(backorderAlert.action, 'updated');
});

test('shouldUseRealtimeChannelSend only uses WS send when channel is subscribed', () => {
  assert.equal(shouldUseRealtimeChannelSend(false, false), false);
  assert.equal(shouldUseRealtimeChannelSend(true, false), false);
  assert.equal(shouldUseRealtimeChannelSend(false, true), false);
  assert.equal(shouldUseRealtimeChannelSend(true, true), true);
});

test('buildRealtimeNotificationFromBroadcast preserves explicit shared alert ID for deduping with Web Push', () => {
  const n = buildRealtimeNotificationFromBroadcast({
    id: 'ssk-shared-12345',
    category: 'product',
    actionType: 'update',
    targetId: 'p-1',
    title: 'อัปเดตรายการสินค้า',
    body: '01-01-1001 - กลอนเหล็ก',
    sender: 'สมชาย ใจดี',
    timestamp: '2026-12-19T08:00:00.000Z',
  });
  assert.equal(n.id, 'ssk-shared-12345');
  assert.equal(n.actor, 'สมชาย ใจดี');
});
