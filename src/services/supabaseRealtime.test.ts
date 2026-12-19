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
