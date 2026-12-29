import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DataStore } from './store.ts';

function withTempStore(fn: (store: DataStore, dbPath: string) => void | Promise<void>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ssk-audit-test-'));
  const dbPath = path.join(dir, 'db.json');
  const store = new DataStore(dbPath);
  store.upsertSyncedUser({
    id: 'test-staff1',
    username: 'staff1',
    password: 'StrongPassword!1',
    role: 'Admin',
    name: 'Staff Admin',
    status: 'Active',
  });
  store.upsertSyncedUser({
    id: 'test-user1',
    username: 'user1',
    password: 'StrongPassword!2',
    role: 'Sale',
    name: 'Sale User',
    status: 'Active',
  });
  return Promise.resolve(fn(store, dbPath)).finally(() => {
    store.flushPersistSync();
    fs.rmSync(dir, { recursive: true, force: true });
  });
}

test('DataStore records product_price audit logs on price/discount changes only', async () => {
  await withTempStore((store) => {
    const product = store.getSnapshot().products[0];
    assert.ok(product, 'seed catalog should have at least one product');

    // Name-only edit should NOT add a product_price audit log
    const nameRes = store.updateProduct(
      product.id,
      { name: `${product.name} (ทดสอบ)` },
      'staff1'
    );
    assert.equal(nameRes.success, true);
    assert.equal(store.getAuditLogs().length, 0);

    // Price edit should record previous and new price + actor metadata
    const priceRes = store.updateProduct(
      product.id,
      { price: product.price + 25, discount: '10%' },
      'staff1'
    );
    assert.equal(priceRes.success, true);
    const logs = store.getAuditLogs();
    assert.equal(logs.length, 1);
    assert.equal(logs[0].category, 'product_price');
    assert.equal(logs[0].actorUsername, 'staff1');
    assert.equal(logs[0].actorRole, 'Admin');
    assert.equal(logs[0].before?.price, product.price);
    assert.equal(logs[0].after?.price, product.price + 25);
    assert.equal(logs[0].after?.discount, '10%');
  });
});

test('DataStore records payment_term changes without duplicate customer+quotation logs', async () => {
  await withTempStore((store) => {
    const cust = store.getSnapshot().customers[0];
    assert.ok(cust);
    store.upsertCustomer({ id: cust.id, code: cust.code, name: cust.name, ownerUsername: 'user1' }, 'admin', true);

    // Direct customer term change logs once
    const directRes = store.upsertCustomer(
      {
        id: cust.id,
        code: cust.code,
        name: cust.name,
        paymentTerm: '60',
        ownerUsername: 'user1',
      },
      'user1'
    );
    assert.equal(directRes.success, true);
    assert.equal(store.getAuditLogs().length, 1);
    assert.equal(store.getAuditLogs()[0].category, 'payment_term');
    assert.equal(store.getAuditLogs()[0].targetType, 'customer');
    assert.equal(store.getAuditLogs()[0].actorRole, 'Sale');

    // Saving a new quotation with a different paymentTerm than customer's default logs ONCE (customer default update)
    const saveRes = store.saveQuotation(
      {
        quoteNumber: 'QT6912001',
        customerId: cust.code,
        customerName: cust.name,
        paymentTerm: '90',
        grandTotal: 1200,
        items: [],
      },
      'user1'
    );
    assert.equal(saveRes.success, true);
    assert.equal(store.getAuditLogs().length, 2);
    assert.equal(store.getAuditLogs()[0].category, 'payment_term');
    assert.equal(store.getAuditLogs()[0].after?.paymentTerm, '90');

    // Updating that quotation's paymentTerm logs quotation payment_term change once (no duplicate customer log)
    const updateQuoteRes = store.saveQuotation(
      {
        quoteNumber: 'QT6912001',
        customerId: cust.code,
        customerName: cust.name,
        paymentTerm: 'เงินสด',
        grandTotal: 1200,
        items: [],
      },
      'staff1'
    );
    assert.equal(updateQuoteRes.success, true);
    assert.equal(store.getAuditLogs().length, 3);
    assert.equal(store.getAuditLogs()[0].targetType, 'quotation');
    assert.equal(store.getAuditLogs()[0].before?.paymentTerm, '90');
    assert.equal(store.getAuditLogs()[0].after?.paymentTerm, 'เงินสด');
  });
});

test('DataStore records quotation_delete and backorder_delete snapshots safely and persists across reload', async () => {
  await withTempStore((store, dbPath) => {
    const qSave = store.saveQuotation(
      {
        quoteNumber: 'QT6912888',
        customerId: 'C-888',
        customerName: 'บจก. ทดสอบค้างส่ง',
        paymentTerm: '30',
        grandTotal: 550,
        items: [
          {
            id: 'line-1',
            productId: 'prod-1',
            code: 'SKU-1',
            name: 'สกรูสแตนเลส',
            pkg: '1:10',
            unit: 'กล่อง',
            basePrice: 550,
            customPrice: 550,
            qty: 1,
            customDiscount: 'net',
            itemDiscVal: 0,
            statusMode: 'normal',
            includeCash: false,
            cashPercent: '0%',
            note: '-',
          },
        ],
      },
      'admin'
    );
    assert.equal(qSave.success, true);

    const qDel = store.deleteQuotation('QT6912888', 'admin');
    assert.equal(qDel.success, true);

    const boSave = store.saveBackorder(
      {
        poNumber: 'PO-999',
        customerId: 'C-888',
        customerName: 'บจก. ทดสอบค้างส่ง',
        images: ['data:image/jpeg;base64,/9j/4AAQSkZJRg=='],
        items: [
          {
            id: 'bo-line-1',
            productId: 'prod-1',
            code: 'SKU-1',
            name: 'สกรูสแตนเลส',
            pkg: '1:10',
            unit: 'กล่อง',
            basePrice: 550,
            customPrice: 550,
            qty: 2,
            customDiscount: 'net',
            itemDiscVal: 0,
            statusMode: 'normal',
            includeCash: false,
            cashPercent: '0%',
            note: '-',
            deliveryDate: '2026-12-25',
          },
        ],
      },
      'staff1'
    );
    assert.equal(boSave.success, true);

    const boDel = store.deleteBackorder(boSave.backorder.id, 'staff1');
    assert.equal(boDel.success, true);

    store.flushPersistSync();
    const reloaded = new DataStore(dbPath);
    const logs = reloaded.getAuditLogs();
    reloaded.flushPersistSync();

    assert.equal(logs.length, 2);
    assert.equal(logs[0].category, 'backorder_delete');
    assert.equal(logs[0].before?.imagesCount, 1);
    assert.equal(JSON.stringify(logs[0]).includes('data:image/'), false);
    assert.equal(logs[0].itemsPreview?.length, 1);

    assert.equal(logs[1].category, 'quotation_delete');
    assert.equal(logs[1].targetId, 'QT6912888');
    assert.equal(logs[1].before?.grandTotal, 550);
    assert.equal(logs[1].itemsPreview?.[0].code, 'SKU-1');
  });
});

test('DataStore supports deleteAuditLog per item and clearAuditLogs for Super Admin', async () => {
  await withTempStore((store) => {
    const product = store.getSnapshot().products[0];
    store.updateProduct(product.id, { price: product.price + 10 }, 'staff1');
    store.updateProduct(product.id, { price: product.price + 20 }, 'staff1');
    assert.equal(store.getAuditLogs().length, 2);

    const firstId = store.getAuditLogs()[0].id;
    const remaining = store.deleteAuditLog(firstId);
    assert.equal(remaining.length, 1);
    assert.equal(store.getAuditLogs().length, 1);
    assert.notEqual(store.getAuditLogs()[0].id, firstId);

    const cleared = store.clearAuditLogs();
    assert.equal(cleared.length, 0);
    assert.equal(store.getAuditLogs().length, 0);
  });
});

test('DataStore tombstones prevent deleted and cleared audit logs from returning on remote sync or reload', async () => {
  await withTempStore((store, dbPath) => {
    const product = store.getSnapshot().products[0];
    store.updateProduct(product.id, { price: product.price + 10 }, 'staff1');
    store.updateProduct(product.id, { price: product.price + 20 }, 'staff1');
    const [newerEntry, olderEntry] = store.getAuditLogs();
    assert.ok(newerEntry && olderEntry);

    store.deleteAuditLog(olderEntry.id);
    store.applyRemoteMirrorSnapshot({ auditLogs: [newerEntry, olderEntry] });
    assert.deepEqual(
      store.getAuditLogs().map((e) => e.id),
      [newerEntry.id]
    );

    store.flushPersistSync();
    const reloaded = new DataStore(dbPath);
    reloaded.applyRemoteMirrorSnapshot({ auditLogs: [newerEntry, olderEntry] });
    assert.deepEqual(
      reloaded.getAuditLogs().map((e) => e.id),
      [newerEntry.id]
    );

    reloaded.clearAuditLogs();
    reloaded.applyRemoteMirrorSnapshot({ auditLogs: [newerEntry, olderEntry] });
    assert.equal(reloaded.getAuditLogs().length, 0);

    const futureEntry = {
      ...newerEntry,
      id: 'audit-future-1',
      createdAt: new Date(Date.now() + 5000).toISOString(),
    };
    reloaded.applyRemoteMirrorSnapshot({ auditLogs: [newerEntry, futureEntry] });
    assert.deepEqual(
      reloaded.getAuditLogs().map((e) => e.id),
      ['audit-future-1']
    );
    reloaded.flushPersistSync();
  });
});

test('DataStore auto-migrates legacy Users role in db.json to Sale on load', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ssk-role-migrate-'));
  const dbPath = path.join(dir, 'db.json');
  try {
    fs.writeFileSync(
      dbPath,
      JSON.stringify({
        schemaVersion: 4,
        products: [],
        customers: [],
        quotations: [],
        users: [
          { id: 'u1', username: 'user1', password: '123', role: 'Users', name: 'พนักงานขาย', status: 'Active' },
          { id: 'u2', username: 'user2', password: '123', role: 'User', name: 'พนักงานขาย 2', status: 'Active' },
        ],
        notifications: [],
        auditLogs: [],
      }),
      'utf8'
    );
    const store = new DataStore(dbPath);
    assert.equal(store.getUserRole('user1'), 'Sale');
    assert.equal(store.getUserRole('user2'), 'Sale');
    store.flushPersistSync();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('DataStore applySheetsPull logs product_price edits for price, discount, and cashPercent changes', async () => {
  await withTempStore((store) => {
    const existing = store.getSnapshot().products;
    assert.ok(existing.length >= 2);
    const p0 = existing[0];
    const p1 = existing[1];

    const updatedProducts = existing.map((p, idx) => {
      if (idx === 0) {
        return { ...p, price: p.price + 50, discount: '12%', cashPercent: '2%' };
      }
      if (idx === 1) {
        return { ...p, name: `${p.name} (ชื่อใหม่)` };
      }
      return p;
    });

    const applied = store.applySheetsPull({
      products: updatedProducts,
      summary: 'ดึงข้อมูลสินค้าจาก Price list',
      actorUsername: 'Google Sheets',
    });

    assert.equal(applied.productsUpdated, true);
    assert.equal(applied.auditLogsUpdated, true);

    const logs = store.getAuditLogs();
    assert.equal(logs.length, 1);
    assert.equal(logs[0].category, 'product_price');
    assert.equal(logs[0].targetId, p0.code);
    assert.equal(logs[0].targetLabel, `[${p0.code}] ${p0.name}`);
    assert.equal(logs[0].actorUsername, 'google-sheets');
    assert.equal(logs[0].actorName, 'Google Sheets');
    assert.equal(logs[0].before?.price, p0.price);
    assert.equal(logs[0].after?.price, p0.price + 50);
    assert.equal(logs[0].before?.discount, p0.discount);
    assert.equal(logs[0].after?.discount, '12%');
    assert.equal(logs[0].before?.cashPercent, p0.cashPercent);
    assert.equal(logs[0].after?.cashPercent, '2%');
    // Name-only change on p1 should NOT create an audit entry
    assert.equal(logs.some((l) => l.targetId === p1.code), false);
  });
});

