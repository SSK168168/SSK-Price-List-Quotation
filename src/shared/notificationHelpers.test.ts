import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampNotificationSwipeLeft,
  computeUnreadCount,
  deleteNotificationOptimistic,
  extractNewUnreadNotifications,
  formatDocumentTitleWithBadge,
  formatGasSheetChangeSummary,
  formatNotificationMessageWithActorName,
  groupNotificationsByDate,
  isSuperAdminNotificationActor,
  markNotificationsReadOptimistic,
  resolveDevicePopupState,
  resolveNotificationActorName,
  resolveNotificationNavigationTarget,
  resolveNotificationSwipeAxis,
  shouldSkipDuplicatePgAlert,
  shouldTriggerNotificationSwipeDelete,
  stripLeadingActorFromMessage,
  syncAppBadgeSafe,
} from './notificationHelpers';
import type { RealtimeNotification } from './types';

function makeNotif(id: string, readBy: string[] = []): RealtimeNotification {
  return {
    id,
    category: 'quotation',
    action: 'created',
    title: `Title ${id}`,
    message: `Msg ${id}`,
    actor: 'staff',
    createdAt: '2026-12-14T08:00:00.000Z',
    readBy,
  };
}

test('computeUnreadCount counts unread items case-insensitively', () => {
  const list = [
    makeNotif('n1', []),
    makeNotif('n2', ['Admin']),
    makeNotif('n3', ['other']),
  ];
  assert.equal(computeUnreadCount(list, 'admin'), 2);
  assert.equal(computeUnreadCount(list, ''), 0);
});

test('extractNewUnreadNotifications seeds on initial load and returns only newly arrived unread items afterwards', () => {
  const seen = new Set<string>();
  const initial = [makeNotif('n1', []), makeNotif('n2', ['admin'])];

  // Initial load should seed seen IDs without triggering popups
  const onInit = extractNewUnreadNotifications(initial, seen, 'admin', false);
  assert.deepEqual(onInit, []);
  assert.ok(seen.has('n1') && seen.has('n2'));

  // Subsequent poll returns only unseen & unread items
  const next = [makeNotif('n3', []), makeNotif('n4', ['admin']), ...initial];
  const onPoll = extractNewUnreadNotifications(next, seen, 'admin', true);
  assert.deepEqual(
    onPoll.map((n) => n.id),
    ['n3']
  );

  // Repeat poll with same items emits nothing
  assert.deepEqual(extractNewUnreadNotifications(next, seen, 'admin', true), []);
});

test('markNotificationsReadOptimistic marks single item or all items read cleanly', () => {
  const list = [makeNotif('n1', []), makeNotif('n2', ['other'])];

  const oneRead = markNotificationsReadOptimistic(list, 'Admin', 'n1');
  assert.equal(computeUnreadCount(oneRead, 'admin'), 1);
  assert.ok(oneRead[0].readBy.includes('admin'));

  const allRead = markNotificationsReadOptimistic(oneRead, 'Admin');
  assert.equal(computeUnreadCount(allRead, 'admin'), 0);
});

test('formatDocumentTitleWithBadge adds and clears unread prefix cleanly', () => {
  assert.equal(
    formatDocumentTitleWithBadge('SSK Price List & Quotation', 3),
    '(3) SSK Price List & Quotation'
  );
  assert.equal(
    formatDocumentTitleWithBadge('(5) SSK Price List & Quotation', 120),
    '(99+) SSK Price List & Quotation'
  );
  assert.equal(
    formatDocumentTitleWithBadge('(3) SSK Price List & Quotation', 0),
    'SSK Price List & Quotation'
  );
});

test('syncAppBadgeSafe calls setAppBadge and clearAppBadge safely across platforms', async () => {
  const calls: Array<{ fn: string; arg?: number }> = [];
  const mockNav = {
    setAppBadge: async (n?: number) => {
      calls.push({ fn: 'setAppBadge', arg: n });
    },
    clearAppBadge: async () => {
      calls.push({ fn: 'clearAppBadge' });
    },
  };

  await syncAppBadgeSafe(4, mockNav);
  await syncAppBadgeSafe(0, mockNav);
  assert.deepEqual(calls, [
    { fn: 'setAppBadge', arg: 4 },
    { fn: 'clearAppBadge' },
  ]);

  // Should not throw if platform API rejects
  await syncAppBadgeSafe(2, {
    setAppBadge: async () => {
      throw new Error('Not supported');
    },
  });
});

test('resolveDevicePopupState distinguishes iOS browser, iOS PWA, GAS iframe, and browser permissions', () => {
  assert.equal(
    resolveDevicePopupState({
      hasNotificationApi: false,
      isIOS: true,
      isStandalone: false,
      isGas: false,
    }),
    'ios-install-required'
  );
  assert.equal(
    resolveDevicePopupState({
      hasNotificationApi: true,
      permission: 'default',
      isIOS: true,
      isStandalone: true,
      isGas: false,
    }),
    'default'
  );
  assert.equal(
    resolveDevicePopupState({
      hasNotificationApi: true,
      permission: 'granted',
      isIOS: false,
      isStandalone: false,
      isGas: false,
    }),
    'granted'
  );
  assert.equal(
    resolveDevicePopupState({
      hasNotificationApi: true,
      permission: 'denied',
      isIOS: false,
      isStandalone: false,
      isGas: false,
    }),
    'denied'
  );
  assert.equal(
    resolveDevicePopupState({
      hasNotificationApi: false,
      isIOS: false,
      isStandalone: false,
      isGas: true,
    }),
    'gas-iframe'
  );
});

test('resolveNotificationActorName resolves usernames to full names across user pools', () => {
  const users = [
    { username: 'admin', name: 'สมชาย ใจดี' },
    { username: 'staff1', name: 'สุดา รักงาน' },
  ];
  const online = [{ username: 'sale2', name: 'วิชัย ขายเก่ง' }];
  assert.equal(resolveNotificationActorName('ADMIN', users, online), 'สมชาย ใจดี');
  assert.equal(resolveNotificationActorName('sale2', users, online), 'วิชัย ขายเก่ง');
  assert.equal(
    resolveNotificationActorName('me1', users, online, { username: 'me1', name: 'กนก สกุลศรี' }),
    'กนก สกุลศรี'
  );
  assert.equal(resolveNotificationActorName('Google Sheets', users, online), 'Google Sheets');
});

test('formatNotificationMessageWithActorName replaces leading username without mutating unrelated words', () => {
  assert.equal(
    formatNotificationMessageWithActorName('admin เพิ่มสินค้า [A1] ท่อเหล็ก', 'admin', 'สมชาย ใจดี'),
    'สมชาย ใจดี เพิ่มสินค้า [A1] ท่อเหล็ก'
  );
  assert.equal(
    formatNotificationMessageWithActorName('staff1: ซิงค์ข้อมูลสำเร็จ', 'staff1', 'สุดา รักงาน'),
    'สุดา รักงาน: ซิงค์ข้อมูลสำเร็จ'
  );
  assert.equal(
    formatNotificationMessageWithActorName('administrator เพิ่มสินค้า', 'admin', 'สมชาย ใจดี'),
    'administrator เพิ่มสินค้า'
  );
});

test('shouldSkipDuplicatePgAlert suppresses postgres_changes alerts within the dedup window', () => {
  const recent = new Map<string, number>();
  recent.set('sku-101', 10_000);

  assert.equal(shouldSkipDuplicatePgAlert(recent, 'SKU-101', 12_500, 4500), true);
  assert.equal(shouldSkipDuplicatePgAlert(recent, 'sku-101', 14_500, 4500), true);
  assert.equal(shouldSkipDuplicatePgAlert(recent, 'sku-101', 14_501, 4500), false);
  assert.equal(shouldSkipDuplicatePgAlert(recent, 'sku-999', 10_500, 4500), false);
  assert.equal(shouldSkipDuplicatePgAlert(recent, '', 10_500, 4500), false);
});

test('formatGasSheetChangeSummary formats new products, price diffs, single-cell edits, and multi-row batches', () => {
  const created = formatGasSheetChangeSummary({
    records: [{ id: 'P1', code: 'P1', name: 'ท่อ PVC', price: 120 }],
    existingById: {},
  });
  assert.equal(created.action, 'created');
  assert.equal(created.title, 'เพิ่มสินค้าใหม่จากสเปรดชีต');
  assert.equal(created.message, 'ท่อ PVC (ราคา 120.00 บาท)');
  assert.equal(created.targetId, 'P1');

  const priceDiff = formatGasSheetChangeSummary({
    records: [{ id: 'P1', code: 'P1', name: 'ท่อ PVC', price: 150 }],
    existingById: { P1: { price: 120 } },
  });
  assert.equal(priceDiff.action, 'updated');
  assert.equal(priceDiff.title, 'แก้ไขราคาสินค้าในสเปรดชีต');
  assert.equal(priceDiff.message, 'ท่อ PVC · ราคาใหม่ 150.00 บาท (เดิม 120.00 บาท)');

  const singleCell = formatGasSheetChangeSummary({
    records: [{ id: 'P2', code: 'P2', name: 'วาล์วน้ำ', price: 95 }],
    existingById: { P2: { price: 95 } },
    singleCellPriceEdit: { column: 5, oldValue: '80', newValue: '95' },
  });
  assert.equal(singleCell.action, 'updated');
  assert.equal(singleCell.title, 'แก้ไขราคาสินค้าในสเปรดชีต');
  assert.equal(singleCell.message, 'วาล์วน้ำ · ราคาใหม่ 95.00 บาท (เดิม 80.00 บาท)');

  const multiRow = formatGasSheetChangeSummary({
    records: [
      { id: 'P1', code: 'P1', name: 'ท่อ PVC', price: 120 },
      { id: 'P2', code: 'P2', name: 'ข้อต่อ', price: 15 },
      { id: 'P3', code: 'P3', name: 'กาวทาท่อ', price: 45 },
    ],
    existingById: { P1: { price: 120 }, P2: { price: 10 }, P3: { price: 45 } },
  });
  assert.equal(multiRow.action, 'updated');
  assert.equal(multiRow.title, 'แก้ไขราคาสินค้าในสเปรดชีต');
  assert.equal(multiRow.message, 'ข้อต่อ · ราคาใหม่ 15.00 บาท (เดิม 10.00 บาท) (และอีก 2 รายการ)');
});

test('deleteNotificationOptimistic removes only the requested item', () => {
  const list = [makeNotif('n1'), makeNotif('n2'), makeNotif('n3')];
  const next = deleteNotificationOptimistic(list, 'n2');
  assert.deepEqual(
    next.map((n) => n.id),
    ['n1', 'n3']
  );
  assert.equal(list.length, 3);
});

test('isSuperAdminNotificationActor matches Super Admin only and stripLeadingActorFromMessage cleans prefix', () => {
  const users = [
    { username: 'root', name: 'สมศักดิ์ ผู้ดูแลสูงสุด', role: 'Super Admin' },
    { username: 'admin1', name: 'สุดา ใจดี', role: 'Admin' },
    { username: 'staff1', name: 'วิชัย ขายเก่ง', role: 'Sale' },
  ];
  assert.equal(isSuperAdminNotificationActor('ROOT', users), true);
  assert.equal(isSuperAdminNotificationActor('สมศักดิ์ ผู้ดูแลสูงสุด', users), true);
  assert.equal(isSuperAdminNotificationActor('admin1', users), false);
  assert.equal(isSuperAdminNotificationActor('staff1', users), false);
  assert.equal(isSuperAdminNotificationActor('Google Sheets', users), false);

  assert.equal(
    stripLeadingActorFromMessage('สมศักดิ์ ผู้ดูแลสูงสุด แก้ไขสินค้า ท่อ PVC', 'root', 'สมศักดิ์ ผู้ดูแลสูงสุด'),
    'แก้ไขสินค้า ท่อ PVC'
  );
  assert.equal(
    stripLeadingActorFromMessage('root: อัปเดตใบเสนอราคา QT-1', 'root', 'สมศักดิ์ ผู้ดูแลสูงสุด'),
    'อัปเดตใบเสนอราคา QT-1'
  );
  assert.equal(
    stripLeadingActorFromMessage('ท่อ PVC · ราคาใหม่ 150.00 บาท', 'Google Sheets', 'Google Sheets'),
    'ท่อ PVC · ราคาใหม่ 150.00 บาท'
  );
});

test('notification swipe-left helpers lock left swipes only, clamp offset, and detect delete threshold', () => {
  // Small jitter remains unlocked
  assert.equal(resolveNotificationSwipeAxis(-4, 2), 'none');
  // Swipe right is ignored (treated as vertical / non-swipe-delete)
  assert.equal(resolveNotificationSwipeAxis(60, 4), 'vertical');
  // Vertical scroll locks vertical
  assert.equal(resolveNotificationSwipeAxis(-15, 40), 'vertical');
  // Clear swipe left locks horizontal
  assert.equal(resolveNotificationSwipeAxis(-30, 5), 'horizontal');

  // Clamping ignores positive (rightward) drag and limits leftward drag to 78% of row width
  assert.equal(clampNotificationSwipeLeft(50, 360), 0);
  assert.equal(clampNotificationSwipeLeft(-45, 360), -45);
  assert.ok(Math.abs(clampNotificationSwipeLeft(-500, 360) - -(360 * 0.78)) < 0.001);

  // Threshold checks (min(88, width * 0.3))
  assert.equal(shouldTriggerNotificationSwipeDelete(-87, 360), false);
  assert.equal(shouldTriggerNotificationSwipeDelete(-88, 360), true);
  assert.equal(shouldTriggerNotificationSwipeDelete(-72, 240), true);
  assert.equal(shouldTriggerNotificationSwipeDelete(100, 360), false);
});

test('groupNotificationsByDate groups items into today, yesterday, and earlier using local calendar days', async () => {
  const { groupNotificationsByDate } = await import('./notificationHelpers.ts');
  const now = new Date(2026, 11, 23, 14, 0, 0); // Dec 23, 2026 14:00 local

  const items = [
    { ...makeNotif('t1'), createdAt: new Date(2026, 11, 23, 13, 30, 0).toISOString() },
    { ...makeNotif('t2'), createdAt: new Date(2026, 11, 23, 0, 5, 0).toISOString() },
    { ...makeNotif('y1'), createdAt: new Date(2026, 11, 22, 23, 55, 0).toISOString() },
    { ...makeNotif('e1'), createdAt: new Date(2026, 11, 20, 9, 0, 0).toISOString() },
    { ...makeNotif('bad'), createdAt: 'not-a-date' },
  ];

  const grouped = groupNotificationsByDate(items, now);
  assert.deepEqual(
    grouped.map((g) => ({ key: g.key, ids: g.items.map((i) => i.id) })),
    [
      { key: 'today', ids: ['t1', 't2'] },
      { key: 'yesterday', ids: ['y1'] },
      { key: 'earlier', ids: ['e1', 'bad'] },
    ]
  );

  // Empty buckets omitted
  const onlyToday = groupNotificationsByDate([items[0]], now);
  assert.deepEqual(onlyToday.map((g) => g.key), ['today']);
  assert.deepEqual(groupNotificationsByDate([], now), []);
});

test('resolveNotificationNavigationTarget links directly to products, quotations, backorders, customers, users, and deleted audit logs', () => {
  const baseData = {
    products: [{ id: 'prod-1', code: '27-02-0122', name: 'ระดับน้ำ มีแม่เหล็ก 24"' }],
    quotations: [{ id: 'qt-id-1', quoteNumber: 'QT2026-0042', customerName: 'ร้านสมชาย' }],
    backorders: [{ id: 'bo-1', poNumber: 'PO-998', customerName: 'หจก. เจริญการช่าง' }],
    customers: [{ id: 'cust-1', code: 'C001', name: 'ร้านสมชาย' }],
    users: [{ id: 'u-1', username: 'somchai', name: 'สมชาย ใจดี' }],
  };

  // Product by targetId, [CODE], and name fallback
  assert.deepEqual(
    resolveNotificationNavigationTarget({
      ...baseData,
      userRole: 'Admin',
      notification: { category: 'product', action: 'updated', targetId: 'prod-1', title: 'แก้ไขสินค้า', message: 'อัปเดตราคา' },
    }),
    { page: 'products', targetId: 'prod-1', searchQuery: '27-02-0122', openDetail: true }
  );
  assert.deepEqual(
    resolveNotificationNavigationTarget({
      ...baseData,
      userRole: 'Sale',
      notification: { category: 'product', action: 'updated', title: 'แก้ไขสินค้า', message: 'ปรับราคา [27-02-0122] สำเร็จ' },
    }),
    { page: 'products', targetId: 'prod-1', searchQuery: '27-02-0122', openDetail: true }
  );
  assert.deepEqual(
    resolveNotificationNavigationTarget({
      ...baseData,
      userRole: 'Sale',
      notification: { category: 'product', action: 'updated', title: 'แก้ไขสินค้า', message: 'เปลี่ยนหมายเหตุ ระดับน้ำ มีแม่เหล็ก 24"' },
    }),
    { page: 'products', targetId: 'prod-1', searchQuery: '27-02-0122', openDetail: true }
  );

  // Quotation by quoteNumber or message extraction
  assert.deepEqual(
    resolveNotificationNavigationTarget({
      ...baseData,
      userRole: 'Sale',
      notification: { category: 'quotation', action: 'created', targetId: 'QT2026-0042', title: 'สร้างใบเสนอราคา', message: 'บันทึกใหม่' },
    }),
    { page: 'history', targetId: 'qt-id-1', searchQuery: 'QT2026-0042', openDetail: true }
  );
  assert.deepEqual(
    resolveNotificationNavigationTarget({
      ...baseData,
      userRole: 'Admin',
      notification: { category: 'quotation', action: 'updated', title: 'แก้ไขใบเสนอราคา', message: 'แก้ไขเลขที่ QT2026-0042 เรียบร้อย' },
    }),
    { page: 'history', targetId: 'qt-id-1', searchQuery: 'QT2026-0042', openDetail: true }
  );

  // Deleted quotation routes Admin to audit-log with search query, non-Admin to history
  assert.deepEqual(
    resolveNotificationNavigationTarget({
      ...baseData,
      userRole: 'Admin',
      notification: { category: 'quotation', action: 'deleted', title: 'ลบใบเสนอราคา', message: 'ลบ QT2026-9999 ออกจากระบบ' },
    }),
    { page: 'audit-log', searchQuery: 'QT2026-9999', openDetail: false, notFound: true }
  );
  assert.deepEqual(
    resolveNotificationNavigationTarget({
      ...baseData,
      userRole: 'Sale',
      notification: { category: 'quotation', action: 'deleted', title: 'ลบใบเสนอราคา', message: 'ลบ QT2026-9999 ออกจากระบบ' },
    }),
    { page: 'history', searchQuery: 'QT2026-9999', openDetail: false, notFound: true }
  );

  // Backorder live vs deleted vs unauthorized role
  assert.deepEqual(
    resolveNotificationNavigationTarget({
      ...baseData,
      userRole: 'Admin',
      notification: { category: 'backorder', action: 'created', targetId: 'bo-1', title: 'เพิ่มค้างส่ง', message: 'PO-998' },
    }),
    { page: 'backorder-records', targetId: 'bo-1', searchQuery: 'PO-998', openDetail: true }
  );
  assert.deepEqual(
    resolveNotificationNavigationTarget({
      ...baseData,
      userRole: 'Super Admin',
      notification: { category: 'backorder', action: 'deleted', title: 'ลบรายการค้างส่ง', message: 'ลบ PO-777' },
    }),
    { page: 'audit-log', searchQuery: 'PO-777', openDetail: false, notFound: true }
  );
  assert.deepEqual(
    resolveNotificationNavigationTarget({
      ...baseData,
      userRole: 'Guest',
      notification: { category: 'backorder', action: 'created', targetId: 'bo-1', title: 'เพิ่มค้างส่ง', message: 'PO-998' },
    }),
    { page: 'history', searchQuery: 'PO-998', openDetail: false, notFound: true }
  );

  // Customer by code or name
  assert.deepEqual(
    resolveNotificationNavigationTarget({
      ...baseData,
      userRole: 'Sale',
      notification: { category: 'customer', action: 'updated', title: 'แก้ไขลูกค้า', message: 'อัปเดตข้อมูล ร้านสมชาย' },
    }),
    { page: 'customers', targetId: 'cust-1', searchQuery: 'C001', openDetail: true }
  );

  // User only opens Users page for Super Admin
  assert.deepEqual(
    resolveNotificationNavigationTarget({
      ...baseData,
      userRole: 'Super Admin',
      notification: { category: 'user', action: 'updated', targetId: 'somchai', title: 'อัปเดตผู้ใช้', message: 'แก้ไขสิทธิ์ somchai' },
    }),
    { page: 'users', targetId: 'u-1', searchQuery: 'somchai', openDetail: true }
  );
  assert.deepEqual(
    resolveNotificationNavigationTarget({
      ...baseData,
      userRole: 'Admin',
      notification: { category: 'user', action: 'updated', targetId: 'somchai', title: 'อัปเดตผู้ใช้', message: 'แก้ไขสิทธิ์ somchai' },
    }),
    { page: 'audit-log', searchQuery: 'somchai', openDetail: false, notFound: true }
  );
});

test('notificationHelpers handle malformed non-array inputs and missing readBy safely', () => {
  const malformedList = [
    { id: 'n1', createdAt: '2026-05-01T00:00:00.000Z', readBy: undefined },
    null,
  ] as unknown as Parameters<typeof computeUnreadCount>[0];

  assert.equal(computeUnreadCount(null as unknown as [], 'alice'), 0);
  assert.equal(computeUnreadCount(malformedList, 'alice'), 1);

  assert.deepEqual(
    extractNewUnreadNotifications(malformedList, new Set(), 'alice', true),
    [malformedList[0]]
  );
  assert.deepEqual(
    markNotificationsReadOptimistic(malformedList, 'alice', 'n1')[0].readBy,
    ['alice']
  );
  assert.deepEqual(deleteNotificationOptimistic(null as unknown as [], 'n1'), []);
  assert.deepEqual(groupNotificationsByDate(null as unknown as []), []);
});




