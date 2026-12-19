import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPushPayload,
  filterRecipientSubscriptions,
  isValidPushEndpoint,
  isValidPushSubscriptionInput,
  removePushSubscriptionRecord,
  upsertPushSubscriptionRecord,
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

test('isValidPushEndpoint accepts HTTPS push endpoints and rejects insecure/local URLs', () => {
  assert.equal(isValidPushEndpoint(VALID_ENDPOINT_A), true);
  assert.equal(isValidPushEndpoint(VALID_ENDPOINT_B), true);
  assert.equal(isValidPushEndpoint('http://fcm.googleapis.com/fcm/send/abc'), false);
  assert.equal(isValidPushEndpoint('https://localhost/push'), false);
  assert.equal(isValidPushEndpoint('https://127.0.0.1/push'), false);
  assert.equal(isValidPushEndpoint('not-a-url'), false);
  assert.equal(isValidPushEndpoint(''), false);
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
    user1: 'Users',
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
});

test('buildPushPayload preserves exact unread badge count including 0', () => {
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
  assert.equal(parsed.badgeCount, 7);

  const parsedZero = JSON.parse(buildPushPayload(notif, 0));
  assert.equal(parsedZero.badgeCount, 0);
});
