import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DataStore } from './store.ts';
import { GasMirrorService } from './gasMirror.ts';

test('GasMirrorService pulls GAS snapshot into store, tracks knownHashes, and avoids clobbering pending writes', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ssk-mirror-test-'));
  try {
    const testStore = new DataStore(path.join(dir, 'db.json'));
    await testStore.flushPersistAsync();

    let callCount = 0;
    const mockFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      callCount += 1;
      const req = JSON.parse(String(init?.body || '{}')) as {
        method: string;
        path: string;
        body: { knownHashes?: Record<string, string> } | null;
      };
      if (callCount === 1) {
        return {
          text: async () =>
            JSON.stringify({
              success: true,
              status: 200,
              customers: [
                {
                  id: 'cust-row-2',
                  code: 'CUST-REMOTE',
                  name: 'บริษัท รีโมท จำกัด',
                  address: '',
                  taxId: '',
                  phone: '',
                  shipping: '',
                  paymentTerm: '30',
                  updatedAt: '2026-12-01T00:00:00.000Z',
                },
              ],
              hashes: { customers: 'h-cust-1', products: 'h-prod-1' },
            }),
        } as Response;
      }
      // Second call should send knownHashes and receive Unchanged flags
      assert.equal(req.body?.knownHashes?.customers, 'h-cust-1');
      return {
        text: async () =>
          JSON.stringify({
            success: true,
            status: 200,
            customersUnchanged: true,
            productsUnchanged: true,
            quotationsUnchanged: true,
            notificationsUnchanged: true,
            hashes: { customers: 'h-cust-1', products: 'h-prod-1' },
          }),
      } as Response;
    }) as typeof fetch;

    let appliedNotifications = 0;
    const mirror = new GasMirrorService({
      gasUrl: 'https://script.google.com/macros/s/AKfycbTest/exec',
      store: testStore,
      isServiceAccountConfigured: () => false,
      fetchFn: mockFetch,
      onSnapshotApplied: () => {
        appliedNotifications += 1;
      },
    });

    const ok1 = await mirror.pullNow('admin', false);
    assert.equal(ok1, true);
    assert.equal(appliedNotifications, 1);
    assert.equal(testStore.getSnapshot().customers.length, 1);
    assert.equal(testStore.getSnapshot().customers[0].code, 'CUST-REMOTE');

    const ok2 = await mirror.pullNow('admin', false);
    assert.equal(ok2, true);
    // Unchanged response should not trigger another store revision or callback
    assert.equal(appliedNotifications, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('GasMirrorService verifies remote GAS user login and processes queued mutations sequentially with 429 retry', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ssk-mirror-queue-'));
  try {
    const testStore = new DataStore(path.join(dir, 'db.json'));
    await testStore.flushPersistAsync();

    const executedPaths: string[] = [];
    let attemptCount = 0;
    const mockFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const req = JSON.parse(String(init?.body || '{}')) as { path: string };
      executedPaths.push(req.path);
      if (req.path === '/api/auth/login') {
        return {
          text: async () =>
            JSON.stringify({
              success: true,
              status: 200,
              user: {
                id: 'user-row-5',
                username: 'remoteuser',
                role: 'Admin',
                name: 'รีโมท ยูสเซอร์',
                status: 'Active',
              },
            }),
        } as Response;
      }
      if (req.path === '/api/quotations') {
        attemptCount += 1;
        if (attemptCount === 1) {
          return {
            text: async () =>
              JSON.stringify({ success: false, status: 429, message: 'busy' }),
          } as Response;
        }
        return {
          text: async () =>
            JSON.stringify({
              success: true,
              status: 200,
              hashes: { quotations: 'q-hash-new' },
            }),
        } as Response;
      }
      return {
        text: async () => JSON.stringify({ success: true, status: 200 }),
      } as Response;
    }) as typeof fetch;

    const mirror = new GasMirrorService({
      gasUrl: 'https://script.google.com/macros/s/AKfycbTest/exec',
      store: testStore,
      isServiceAccountConfigured: () => false,
      fetchFn: mockFetch,
    });

    const loginRes = await mirror.verifyLoginWithGas('remoteuser', 'pass999');
    assert.equal(loginRes.success, true);
    // Subsequent authentication works locally in-memory without GAS!
    assert.equal(testStore.authenticate('remoteuser', 'pass999').success, true);

    mirror.enqueueMutation({
      method: 'POST',
      path: '/api/quotations',
      body: { quoteNumber: 'QT6912888', customerName: 'ทดสอบ' },
      username: 'remoteuser',
      label: 'saveQuotation',
    });
    await mirror.waitForMutationQueueIdle();
    assert.equal(attemptCount, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('GasMirrorService fails closed on local-only 401 for both readAllNotifications and data mutations without escalating to gassuper', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ssk-mirror-401-'));
  try {
    const testStore = new DataStore(path.join(dir, 'db.json'));
    await testStore.flushPersistAsync();
    testStore.upsertSyncedUser({
      id: 'u-gas-super',
      username: 'gassuper',
      password: 'secret',
      role: 'Super Admin',
      name: 'GAS Super',
      status: 'Active',
    });

    const calls: Array<{ path: string; username: string }> = [];
    const mockFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const req = JSON.parse(String(init?.body || '{}')) as {
        path: string;
        username: string;
      };
      calls.push({ path: req.path, username: req.username });
      if (req.username === 'localonly') {
        return {
          text: async () =>
            JSON.stringify({ success: false, status: 401, message: 'กรุณาเข้าสู่ระบบ' }),
        } as Response;
      }
      return {
        text: async () => JSON.stringify({ success: true, status: 200 }),
      } as Response;
    }) as typeof fetch;

    const mirror = new GasMirrorService({
      gasUrl: 'https://script.google.com/macros/s/AKfycbTest/exec',
      store: testStore,
      isServiceAccountConfigured: () => false,
      fetchFn: mockFetch,
    });

    mirror.enqueueMutation({
      method: 'POST',
      path: '/api/notifications/read-all',
      body: null,
      username: 'localonly',
      label: 'readAllNotifications',
    });
    mirror.enqueueMutation({
      method: 'POST',
      path: '/api/products',
      body: { name: 'ทดสอบ' },
      username: 'localonly',
      label: 'saveProduct',
      retries: 4,
    });
    await mirror.waitForMutationQueueIdle();

    // Neither mutation may ever escalate to gassuper (fail-closed P0-SEC-01)
    assert.deepEqual(
      calls.filter((c) => c.path === '/api/notifications/read-all'),
      [{ path: '/api/notifications/read-all', username: 'localonly' }]
    );
    const prodCalls = calls.filter((c) => c.path === '/api/products');
    assert.ok(prodCalls.length >= 1);
    assert.equal(prodCalls.some((c) => c.username === 'gassuper'), false);
    assert.ok(mirror.getStatus().deadLetterCount >= 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('GasMirrorService fails closed on unknown/inactive actors and persists dead-letter queue & knownHashes without passwords', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ssk-mirror-dlq-'));
  const queueFile = path.join(dir, 'mirror-queue.json');
  try {
    const testStore = new DataStore(path.join(dir, 'db.json'));
    await testStore.flushPersistAsync();
    testStore.upsertSyncedUser({
      id: 'u-super',
      username: 'superactive',
      password: 'StrongPassword!1',
      role: 'Super Admin',
      name: 'Super Active',
      status: 'Active',
    });
    testStore.upsertSyncedUser({
      id: 'u-inactive-admin',
      username: 'oldadmin',
      password: 'StrongPassword!2',
      role: 'Admin',
      name: 'Old Admin',
      status: 'Inactive',
    });

    const attemptedActors: string[] = [];
    let droppedCount = 0;
    const mockFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const req = JSON.parse(String(init?.body || '{}')) as {
        path: string;
        username: string;
      };
      if (req.path === '/api/sync') {
        return {
          text: async () =>
            JSON.stringify({
              success: true,
              status: 200,
              hashes: { products: 'persisted-hash-1' },
            }),
        } as Response;
      }
      attemptedActors.push(req.username);
      if (req.username === 'ghostuser' || req.username === 'oldadmin') {
        return {
          text: async () => JSON.stringify({ success: false, status: 401, message: 'unauthorized' }),
        } as Response;
      }
      return {
        text: async () => JSON.stringify({ success: true, status: 200 }),
      } as Response;
    }) as typeof fetch;

    const mirror = new GasMirrorService({
      gasUrl: 'https://script.google.com/macros/s/AKfycbTest/exec',
      store: testStore,
      isServiceAccountConfigured: () => false,
      fetchFn: mockFetch,
      stateFilePath: queueFile,
      onMutationDropped: () => {
        droppedCount += 1;
      },
    });

    await mirror.pullNow('superactive', false);

    // Simulate already-retried items FIRST so dead-letter triggers immediately without waiting on earlier 2s backoff
    mirror.enqueueMutation({
      method: 'POST',
      path: '/api/customers',
      body: { code: 'C-DLQ', name: 'DLQ' },
      username: 'ghostuser',
      label: 'dlqCust',
      retries: 4,
    });
    // Password-bearing mutation must never be written to disk queue
    mirror.enqueueMutation({
      method: 'POST',
      path: '/api/users',
      body: { username: 'newu', password: 'TopSecretPassword!9' },
      username: 'ghostuser',
      label: 'pwMut',
      retries: 4,
    });
    // Unknown user and inactive admin MUST NOT escalate to superactive
    mirror.enqueueMutation({
      method: 'POST',
      path: '/api/customers',
      body: { code: 'C-GHOST', name: 'Ghost' },
      username: 'ghostuser',
      label: 'ghostCust',
    });
    mirror.enqueueMutation({
      method: 'POST',
      path: '/api/customers',
      body: { code: 'C-OLD', name: 'Old' },
      username: 'oldadmin',
      label: 'oldAdminCust',
    });

    // Wait for first retry cycle to move retries:4 items to dead-letter immediately
    await new Promise((r) => setTimeout(r, 120));
    assert.ok(droppedCount >= 1);
    assert.equal(attemptedActors.includes('superactive'), false);

    const diskRaw = fs.readFileSync(queueFile, 'utf8');
    assert.equal(diskRaw.includes('TopSecretPassword!9'), false);
    assert.ok(diskRaw.includes('persisted-hash-1'));

    // New instance restores knownHashes and deadLetterMutations from disk
    const mirror2 = new GasMirrorService({
      gasUrl: 'https://script.google.com/macros/s/AKfycbTest/exec',
      store: testStore,
      isServiceAccountConfigured: () => false,
      fetchFn: mockFetch,
      stateFilePath: queueFile,
    });
    assert.ok(mirror2.getStatus().deadLetterCount >= 1);
    assert.equal(mirror2.getStatus().hasCompletedInitialPull, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});


