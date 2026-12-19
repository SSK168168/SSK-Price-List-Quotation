import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeUnreadCount,
  extractNewUnreadNotifications,
  formatDocumentTitleWithBadge,
  formatNotificationMessageWithActorName,
  markNotificationsReadOptimistic,
  resolveDevicePopupState,
  resolveNotificationActorName,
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

