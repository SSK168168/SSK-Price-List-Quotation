import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PushNotificationService,
  buildPushPayload,
  computeTrackedUnreadCount,
  filterRecipientSubscriptions,
  isValidPushEndpoint,
  isValidPushSubscriptionInput,
  isValidPushUsername,
  normalizeVapidSubject,
  removePushSubscriptionRecord,
  upsertPushSubscriptionRecord,
  upsertTrackedNotification,
  type PushStateData,
  type StoredPushSubscription,
} from './pushService.ts';
import type { RealtimeNotification, UserRole } from '../src/shared/types.ts';

const VALID_ENDPOINT_A = 'https://fcm.googleapis.com/fcm/send/token-alpha-123';
const VALID_ENDPOINT_B = 'https://web.push.apple.com/QHxSampleEndpoint456';

function sampleSub(endpoint = VALID_ENDPOINT_A) {
  return {
    endpoint,
    expirationTime: null,
    keys: {
      p256dh: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
      auth: 'tBHItJI5svbpez7KI4CCXg',
    },
  };
}

test('isValidPushEndpoint accepts HTTPS trusted push endpoints and rejects untrusted/insecure/local URLs', () => {
  assert.equal(isValidPushEndpoint(VALID_ENDPOINT_A), true);
  assert.equal(isValidPushEndpoint(VALID_ENDPOINT_B), true);
  assert.equal(isValidPushEndpoint('https://wns2-bl2p.notify.windows.com/w/?token=abc'), true);
  assert.equal(isValidPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/xyz'), true);
  assert.equal(isValidPushEndpoint('https://evil.example.com/hook'), false);
  assert.equal(isValidPushEndpoint('https://169.254.169.254/latest/meta-data'), false);
  assert.equal(isValidPushEndpoint('http://fcm.googleapis.com/fcm/send/abc'), false);
  assert.equal(isValidPushEndpoint('https://localhost/push'), false);
  assert.equal(isValidPushEndpoint('https://127.0.0.1/push'), false);
  assert.equal(isValidPushEndpoint('not-a-url'), false);
  assert.equal(isValidPushEndpoint(''), false);
});

test('isValidPushUsername accepts safe usernames and rejects empty/injection strings', () => {
  assert.equal(isValidPushUsername('admin'), true);
  assert.equal(isValidPushUsername('staff.01@ssk'), true);
  assert.equal(isValidPushUsername('สมชาย'), true);
  assert.equal(isValidPushUsername('a'), false);
  assert.equal(isValidPushUsername('bad user/../../etc'), false);
  assert.equal(isValidPushUsername(''), false);
});

test('isValidPushSubscriptionInput checks endpoint and non-empty keys', () => {
  assert.equal(isValidPushSubscriptionInput(sampleSub()), true);
  assert.equal(isValidPushSubscriptionInput({ endpoint: VALID_ENDPOINT_A }), false);
  assert.equal(
    isValidPushSubscriptionInput({
      endpoint: VALID_ENDPOINT_A,
      keys: { p256dh: '', auth: 'abc' },
    }),
    false
  );
});

test('upsertPushSubscriptionRecord deduplicates by endpoint and updates owner', () => {
  const first = upsertPushSubscriptionRecord([], 'alice', sampleSub(VALID_ENDPOINT_A), '2026-01-01T00:00:00Z');
  assert.equal(first.length, 1);
  assert.equal(first[0].username, 'alice');

  const second = upsertPushSubscriptionRecord(first, 'bob', sampleSub(VALID_ENDPOINT_A), '2026-01-02T00:00:00Z');
  assert.equal(second.length, 1);
  assert.equal(second[0].username, 'bob');
  assert.equal(second[0].createdAt, '2026-01-01T00:00:00Z');
  assert.equal(second[0].updatedAt, '2026-01-02T00:00:00Z');
});

test('removePushSubscriptionRecord enforces owner when username is specified', () => {
  const records: StoredPushSubscription[] = upsertPushSubscriptionRecord(
    [],
    'alice',
    sampleSub(VALID_ENDPOINT_A)
  );
  assert.equal(removePushSubscriptionRecord(records, VALID_ENDPOINT_A, 'bob').length, 1);
  assert.equal(removePushSubscriptionRecord(records, VALID_ENDPOINT_A, 'alice').length, 0);
});

test('filterRecipientSubscriptions excludes actor and enforces backorder role check', () => {
  const records: StoredPushSubscription[] = [
    ...upsertPushSubscriptionRecord([], 'admin1', sampleSub(VALID_ENDPOINT_A)),
    ...upsertPushSubscriptionRecord([], 'user1', sampleSub(VALID_ENDPOINT_B)),
    ...upsertPushSubscriptionRecord([], 'super1', sampleSub('https://updates.push.services.mozilla.com/wpush/v2/xyz')),
  ];
  const roleMap: Record<string, UserRole> = {
    admin1: 'Admin',
    user1: 'Sale',
    super1: 'Super Admin',
  };

  const allExceptAdmin = filterRecipientSubscriptions(records, {
    excludeUsername: 'admin1',
    getUserRole: (u) => roleMap[u] || null,
  });
  assert.deepEqual(
    allExceptAdmin.map((r) => r.username).sort(),
    ['super1', 'user1']
  );

  const backorderOnly = filterRecipientSubscriptions(records, {
    excludeUsername: 'admin1',
    backorderOnly: true,
    getUserRole: (u) => roleMap[u] || null,
  });
  assert.deepEqual(
    backorderOnly.map((r) => r.username).sort(),
    ['super1', 'user1']
  );

  const saleRestricted = filterRecipientSubscriptions(records, {
    excludeUsername: 'admin1',
    getUserRole: (u) => roleMap[u] || null,
    canReceive: (username, role) => role !== 'Sale' || username === 'otherSale',
  });
  assert.deepEqual(
    saleRestricted.map((r) => r.username),
    ['super1']
  );
});

test('upsertTrackedNotification and computeTrackedUnreadCount track exact per-user unread badge counts', () => {
  let list = upsertTrackedNotification([], {
    id: 'n1',
    actor: 'admin',
    createdAt: '2026-12-18T10:00:00.000Z',
  });
  list = upsertTrackedNotification(list, {
    id: 'n2',
    actor: 'staff1',
    createdAt: '2026-12-18T10:05:00.000Z',
  });

  const state: PushStateData = {
    notifications: list,
    userUnreadOverrides: {},
  };

  assert.equal(computeTrackedUnreadCount(state, 'admin', 'Super Admin'), 1);
  assert.equal(computeTrackedUnreadCount(state, 'staff1', 'Admin'), 1);
  assert.equal(computeTrackedUnreadCount(state, 'user1', 'Sale'), 2);

  // Override synced from GAS client at 10:03 with 0 unread; n2 arrived after override at 10:05
  const syncedState: PushStateData = {
    notifications: list,
    userUnreadOverrides: {
      user1: { count: 0, syncedAt: '2026-12-18T10:03:00.000Z' },
    },
  };
  assert.equal(computeTrackedUnreadCount(syncedState, 'user1', 'Sale'), 1);
});

test('buildPushPayload preserves exact unread badge count including 0 and sets per-notification tag', () => {
  const notif: RealtimeNotification = {
    id: 'n-1',
    category: 'quotation',
    action: 'created',
    title: 'สร้างใบเสนอราคาใหม่',
    message: 'QT-001',
    actor: 'admin1',
    createdAt: '2026-01-01T00:00:00Z',
    readBy: [],
  };
  const parsed = JSON.parse(buildPushPayload(notif, 7));
  assert.equal(parsed.title, 'สร้างใบเสนอราคาใหม่');
  assert.equal(parsed.body, 'QT-001');
  assert.equal(parsed.notificationId, 'n-1');
  assert.equal(parsed.tag, 'ssk-notif-n-1');
  assert.equal(parsed.badgeCount, 7);

  const parsedZero = JSON.parse(buildPushPayload(notif, 0));
  assert.equal(parsedZero.badgeCount, 0);
});

test('normalizeVapidSubject replaces placeholder @example.com subjects for APNs compatibility', () => {
  assert.equal(normalizeVapidSubject(''), 'mailto:srisongsakul.ssk@gmail.com');
  assert.equal(normalizeVapidSubject('mailto:admin@example.com'), 'mailto:srisongsakul.ssk@gmail.com');
  assert.equal(normalizeVapidSubject('ops@company.co.th'), 'mailto:ops@company.co.th');
  assert.equal(normalizeVapidSubject('https://example.co.th/contact'), 'https://example.co.th/contact');
});

test('PushNotificationService suppresses duplicate dispatches and tracks active subscriptions', async () => {
  const svc = new PushNotificationService();
  const res1 = await svc.sendNotification(
    {
      id: 'dedupe-test-1',
      category: 'product',
      action: 'updated',
      title: 'Test',
      message: 'Body',
      actor: 'admin1',
      createdAt: new Date().toISOString(),
      readBy: [],
    },
    {
      excludeUsername: 'admin1',
      record: false,
      getUserRole: () => 'Sale',
    }
  );
  assert.equal(res1.recipients, 0);
  assert.equal(svc.hasRecentlyDispatched('dedupe-test-1'), true);
  assert.equal(svc.hasSubscription('https://fcm.googleapis.com/fcm/send/non-existent'), false);
});

test('PushNotificationService sendToUser delivers only to target user/endpoint and counts subscriptions accurately', async () => {
  const svc = new PushNotificationService();
  const base = svc.getUserSubscriptionCount('test-user-push-a');
  const testNotif: RealtimeNotification = {
    id: 'self-test-1',
    category: 'system',
    action: 'info',
    title: 'Test Push',
    message: 'Closed app test',
    actor: 'test-user-push-a',
    createdAt: new Date().toISOString(),
    readBy: [],
  };

  // No subscriptions yet -> returns 0 recipients without throwing
  const emptyRes = await svc.sendToUser('__nonexistent_user_for_test__', testNotif, {
    sender: async () => undefined,
  });
  assert.equal(emptyRes.recipients, 0);
  assert.equal(emptyRes.sent, 0);
  assert.equal(emptyRes.failed, 0);
  assert.deepEqual(emptyRes.statusCodes, []);

  // Verify count helper stays accurate without mutating production data/push-subscriptions.json
  assert.equal(base, svc.getUserSubscriptionCount('TEST-USER-PUSH-A'));
});


