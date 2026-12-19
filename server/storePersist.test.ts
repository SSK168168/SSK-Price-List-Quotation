import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DataStore } from './store.ts';

function makeTempDbPath(): { dir: string; dbPath: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ssk-store-test-'));
  return { dir, dbPath: path.join(dir, 'db.json') };
}

test('DataStore increments revision and flushes compact JSON asynchronously without blocking caller', async () => {
  const { dir, dbPath } = makeTempDbPath();
  try {
    const testStore = new DataStore(dbPath);
    const revStart = testStore.getRevision();

    const t0 = performance.now();
    const res = testStore.saveQuotation(
      {
        quoteNumber: 'QT6912901',
        customerName: 'ร้านทดสอบความเร็ว',
        grandTotal: 1500,
        items: [
          {
            id: 'item-1',
            productId: 'prod-1',
            code: '01-01-1001',
            name: 'กลอนเหล็ก',
            pkg: '1 : 20',
            unit: 'โหล',
            basePrice: 150,
            customPrice: 150,
            qty: 10,
            customDiscount: 'net',
            itemDiscVal: 0,
            statusMode: 'normal',
            includeCash: false,
            cashPercent: '0%',
            note: '-',
          },
        ],
      },
      'admin',
      { expectNew: true }
    );
    const elapsedMs = performance.now() - t0;

    assert.equal(res.success, true);
    assert.ok(testStore.getRevision() > revStart);
    assert.ok(elapsedMs < 200, `Expected fast in-memory mutation, took ${elapsedMs}ms`);

    await testStore.flushPersistAsync();
    const written = fs.readFileSync(dbPath, 'utf8');
    assert.ok(written.includes('QT6912901'));
    // Compact JSON must not be pretty-printed with 2-space indentation
    assert.equal(written.includes('\n  "products":'), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('DataStore flushPersistSync writes dirty changes immediately and upsertSyncedUser + applyRemoteMirrorSnapshot update state cleanly', async () => {
  const { dir, dbPath } = makeTempDbPath();
  try {
    const testStore = new DataStore(dbPath);
    await testStore.flushPersistAsync();

    const inserted = testStore.upsertSyncedUser({
      id: 'user-gas-1',
      username: 'sales2',
      password: 'secret',
      role: 'Admin',
      name: 'พนักงานขาย 2',
      phone: '081-234-5678',
      status: 'Active',
    });
    assert.equal(inserted, true);

    const auth = testStore.authenticate('sales2', 'secret');
    assert.equal(auth.success, true);
    if (auth.success) {
      assert.equal(auth.user.role, 'Admin');
    }

    // Repeated upsert with identical fields should be a no-op
    const unchanged = testStore.upsertSyncedUser({
      id: 'user-gas-1',
      username: 'sales2',
      password: 'secret',
      role: 'Admin',
      name: 'พนักงานขาย 2',
      phone: '081-234-5678',
      status: 'Active',
    });
    assert.equal(unchanged, false);

    const revBeforeMirror = testStore.getRevision();
    const applied = testStore.applyRemoteMirrorSnapshot({
      customers: [
        {
          id: 'cust-gas-1',
          code: 'CUST-GAS',
          name: 'ลูกค้าจาก GAS',
          address: '',
          taxId: '',
          phone: '',
          shipping: '',
          paymentTerm: '30',
          updatedAt: new Date().toISOString(),
        },
      ],
    });
    assert.equal(applied.changed, true);
    assert.equal(applied.customersUpdated, true);
    assert.ok(testStore.getRevision() > revBeforeMirror);

    testStore.flushPersistSync();
    const reloaded = new DataStore(dbPath);
    assert.equal(reloaded.getSnapshot().customers.length, 1);
    assert.equal(reloaded.getSnapshot().customers[0].code, 'CUST-GAS');
    assert.equal(reloaded.authenticate('sales2', 'secret').success, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
