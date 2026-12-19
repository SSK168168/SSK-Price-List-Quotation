import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCachedSnapshot, parseCachedSnapshot } from './snapshotCache.ts';

test('buildCachedSnapshot never stores users/passwords and keeps notification cap', () => {
  const notifications = Array.from({ length: 80 }, (_, idx) => ({
    id: `n-${idx}`,
    category: 'product' as const,
    action: 'updated' as const,
    title: `T${idx}`,
    message: `M${idx}`,
    actor: 'admin',
    createdAt: '2026-01-01T00:00:00Z',
    readBy: [],
  }));
  const snap = buildCachedSnapshot({
    username: 'AdminUser',
    role: 'Admin',
    products: [],
    customers: [],
    quotations: [],
    backorders: [],
    categoryRules: [],
    notifications,
  });
  assert.equal(snap.username, 'adminuser');
  assert.equal(snap.notifications.length, 60);
  assert.equal('users' in snap, false);
});

test('parseCachedSnapshot rejects mismatched username and corrupted JSON', () => {
  const snap = buildCachedSnapshot({
    username: 'alice',
    role: 'Users',
    products: [],
    customers: [],
    quotations: [],
    categoryRules: [],
    notifications: [],
  });
  const encoded = JSON.stringify(snap);

  assert.equal(parseCachedSnapshot(encoded, 'bob', 'Users'), null);
  assert.equal(parseCachedSnapshot('{bad-json', 'alice', 'Users'), null);
  assert.notEqual(parseCachedSnapshot(encoded, 'alice', 'Users'), null);
});
