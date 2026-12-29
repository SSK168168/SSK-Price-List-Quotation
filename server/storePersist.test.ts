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

test('DataStore addProduct and updateProduct reject invalid or negative prices while allowing zero', async () => {
  const { dir, dbPath } = makeTempDbPath();
  try {
    const testStore = new DataStore(dbPath);
    const badText = testStore.addProduct({ code: 'T-1', name: 'สินค้าทดสอบ', price: 'abc' as unknown as number }, 'admin');
    assert.equal(badText.success, false);
    const badSuffix = testStore.addProduct({ code: 'T-1', name: 'สินค้าทดสอบ', price: '12abc' as unknown as number }, 'admin');
    assert.equal(badSuffix.success, false);
    const badNeg = testStore.addProduct({ code: 'T-1', name: 'สินค้าทดสอบ', price: -5 }, 'admin');
    assert.equal(badNeg.success, false);

    const zeroOk = testStore.addProduct({ code: 'T-ZERO', name: 'สินค้าฟรี', price: 0 }, 'admin');
    assert.equal(zeroOk.success, true);
    if (zeroOk.success) {
      assert.equal(zeroOk.product.price, 0);
      const blankUpdate = testStore.updateProduct(zeroOk.product.id, { price: '' as unknown as number }, 'admin');
      assert.equal(blankUpdate.success, false);
      const badSuffixUpdate = testStore.updateProduct(zeroOk.product.id, { price: '50x' as unknown as number }, 'admin');
      assert.equal(badSuffixUpdate.success, false);
      const negUpdate = testStore.updateProduct(zeroOk.product.id, { price: -1 }, 'admin');
      assert.equal(negUpdate.success, false);
      const commaUpdate = testStore.updateProduct(zeroOk.product.id, { price: '1,250.5' as unknown as number }, 'admin');
      assert.equal(commaUpdate.success, true);
      if (commaUpdate.success) {
        assert.equal(commaUpdate.product.price, 1250.5);
      }
    }
    testStore.flushPersistSync();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('DataStore applyRemoteMirrorSnapshot preserves local backorder images when omitted and clears when remote sends empty array', async () => {
  const { dir, dbPath } = makeTempDbPath();
  try {
    const testStore = new DataStore(dbPath);
    const imgUrl = 'https://drive.google.com/thumbnail?id=1AbCdEfGhIjKlMnOpQr&sz=w1600';
    const saved = testStore.saveBackorder(
      {
        customerName: 'ร้านทดสอบรูปค้างส่ง',
        poNumber: 'PO-IMG-1',
        images: [imgUrl],
        items: [
          {
            id: 'i1',
            productId: 'p1',
            code: 'P-1',
            name: 'สว่าน',
            pkg: '-',
            unit: 'ตัว',
            basePrice: 500,
            customPrice: 500,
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
      'admin'
    );
    assert.equal(saved.success, true);

    const baseBo = testStore.getSnapshot().backorders[0];
    const withoutImagesKey = { ...baseBo };
    delete withoutImagesKey.images;
    testStore.applyRemoteMirrorSnapshot({ backorders: [withoutImagesKey] });
    assert.deepEqual(testStore.getSnapshot().backorders[0].images, [imgUrl]);

    // Explicit clear via saveBackorder emits images: []
    const clearedSave = testStore.saveBackorder({ ...baseBo, images: [] }, 'admin');
    assert.equal(clearedSave.success, true);
    if (clearedSave.success) {
      assert.equal(Object.prototype.hasOwnProperty.call(clearedSave.backorder, 'images'), true);
      assert.deepEqual(clearedSave.backorder.images, []);
    }

    // Re-seed and clear via remote mirror explicit images: []
    testStore.applyRemoteMirrorSnapshot({ backorders: [{ ...withoutImagesKey, images: [imgUrl] }] });
    assert.deepEqual(testStore.getSnapshot().backorders[0].images, [imgUrl]);
    testStore.applyRemoteMirrorSnapshot({ backorders: [{ ...withoutImagesKey, images: [] }] });
    assert.deepEqual(testStore.getSnapshot().backorders[0].images, []);

    testStore.flushPersistSync();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});


test('DataStore saveQuotation recomputes grandTotal server-side, normalizes validDays, and preserves existing customer fields when quotation leaves them blank', async () => {
  const { dir, dbPath } = makeTempDbPath();
  try {
    const testStore = new DataStore(dbPath);
    const seeded = testStore.upsertCustomer(
      {
        code: 'C-KEEP',
        name: 'บริษัท เก็บข้อมูล จำกัด',
        branch: 'สำนักงานใหญ่',
        address: '123 ถนนสุขุมวิท',
        taxId: '0105551234567',
        phone: '02-111-2222',
        shipping: 'ขนส่งเอกชน',
        paymentTerm: '30',
      },
      'admin',
      false
    );
    assert.equal(seeded.success, true);

    const saved = testStore.saveQuotation(
      {
        quoteNumber: 'QT6912950',
        customerId: 'C-KEEP',
        customerName: 'บริษัท เก็บข้อมูล จำกัด',
        customerBranch: '',
        customerAddress: '',
        customerTaxId: '',
        customerContact: '',
        customerShipping: '',
        validDays: '15 วัน',
        includeVat: true,
        grandTotal: 999999,
        items: [
          {
            id: 'item-1',
            productId: 'prod-1',
            code: '01-01-1001',
            name: 'กลอนเหล็ก',
            pkg: '1 : 20',
            unit: 'โหล',
            basePrice: 100,
            customPrice: 100,
            qty: 2,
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
    assert.equal(saved.success, true);
    if (saved.success) {
      // 2 * 100 = 200 + 7% VAT = 214
      assert.equal(saved.quotation.grandTotal, 214);
      assert.equal(saved.quotation.validDays, '15');
    }

    const cust = testStore.getSnapshot().customers.find((c) => c.code === 'C-KEEP');
    assert.ok(cust);
    assert.equal(cust.branch, 'สำนักงานใหญ่');
    assert.equal(cust.address, '123 ถนนสุขุมวิท');
    assert.equal(cust.taxId, '0105551234567');
    assert.equal(cust.phone, '02-111-2222');
    assert.equal(cust.shipping, 'ขนส่งเอกชน');

    // Explicit edit (silentNotification = false) can still clear fields to ""
    const cleared = testStore.upsertCustomer(
      {
        id: cust.id,
        code: cust.code,
        name: cust.name,
        shipping: '',
      },
      'admin',
      false
    );
    assert.equal(cleared.success, true);
    if (cleared.success) {
      assert.equal(cleared.customer.shipping, '');
    }

    testStore.flushPersistSync();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('DataStore deleteUser refuses deleting the last active Super Admin', async () => {
  const { dir, dbPath } = makeTempDbPath();
  try {
    const testStore = new DataStore(dbPath);
    const superAdmin = testStore.getSafeUsers().find((u) => u.role === 'Super Admin' && u.status === 'Active');
    assert.ok(superAdmin);

    const blocked = testStore.deleteUser(superAdmin.id, 'staff1');
    assert.equal(blocked.success, false);
    assert.ok(testStore.getSafeUsers().some((u) => u.id === superAdmin.id));
    testStore.flushPersistSync();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('DataStore applyRemoteMirrorSnapshot preserves local internalNote when remote omits the key and clears when remote sends empty string', async () => {
  const { dir, dbPath } = makeTempDbPath();
  try {
    const testStore = new DataStore(dbPath);
    const saved = testStore.saveQuotation(
      {
        quoteNumber: 'QT6912999',
        customerName: 'ร้านทดสอบโน้ตภายใน',
        note: 'หมายเหตุ A4',
        internalNote: 'ลดพิเศษห้ามลบ',
        grandTotal: 100,
        items: [
          {
            id: 'i1',
            productId: 'p1',
            code: 'P-1',
            name: 'ค้อน',
            pkg: '-',
            unit: 'อัน',
            basePrice: 100,
            customPrice: 100,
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
      'admin',
      { expectNew: true }
    );
    assert.equal(saved.success, true);

    // Simulate legacy GAS mirror response that lacks the `internalNote` key altogether
    const baseQuote = testStore.getSnapshot().quotations[0];
    const withoutKey = { ...baseQuote };
    delete withoutKey.internalNote;
    testStore.applyRemoteMirrorSnapshot({ quotations: [withoutKey] });
    assert.equal(testStore.getSnapshot().quotations[0].internalNote, 'ลดพิเศษห้ามลบ');

    // Simulate updated GAS mirror response where user explicitly cleared `internalNote` to ''
    testStore.applyRemoteMirrorSnapshot({ quotations: [{ ...withoutKey, internalNote: '' }] });
    assert.equal(testStore.getSnapshot().quotations[0].internalNote, '');

    testStore.flushPersistSync();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('DataStore hashes seed/saved passwords, upgrades legacy plaintext db.json passwords on load, and enforces 0o600 permissions', async () => {
  const { dir, dbPath } = makeTempDbPath();
  try {
    const testStore = new DataStore(dbPath);
    const seedUsers = testStore.getUsersForAdmin();
    assert.ok(seedUsers.length >= 1);
    for (const u of seedUsers) {
      assert.ok(String(u.password || '').startsWith('$ssk-pbkdf2$'), `expected hashed password for ${u.username}`);
    }
    const rawOnDisk = fs.readFileSync(dbPath, 'utf8');
    assert.equal(rawOnDisk.includes('"password":"1234"'), false);
    if (process.platform !== 'win32') {
      const mode = fs.statSync(dbPath).mode & 0o777;
      assert.equal(mode, 0o600);
    }

    // Simulate legacy db.json with plaintext password and loose file permissions
    const parsedLegacy = JSON.parse(rawOnDisk) as { users: Array<Record<string, unknown>> };
    parsedLegacy.users.push({
      id: 'user-legacy',
      username: 'legacy1',
      password: 'legacy-plaintext-password',
      role: 'Sale',
      name: 'Legacy User',
      status: 'Active',
    });
    fs.writeFileSync(dbPath, JSON.stringify(parsedLegacy), { encoding: 'utf8', mode: 0o644 });

    const migratedStore = new DataStore(dbPath);
    const authOk = migratedStore.authenticate('legacy1', 'legacy-plaintext-password');
    assert.equal(authOk.success, true);

    const migratedDisk = fs.readFileSync(dbPath, 'utf8');
    assert.equal(migratedDisk.includes('legacy-plaintext-password'), false);
    if (process.platform !== 'win32') {
      const modeAfter = fs.statSync(dbPath).mode & 0o777;
      assert.equal(modeAfter, 0o600);
    }
    migratedStore.flushPersistSync();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('DataStore avoids weak hardcoded seed passwords and enforces minimum 8-char password on saveUser', () => {
  const { dir, dbPath } = makeTempDbPath();
  try {
    const prevEnv = process.env.SEED_ADMIN_PASSWORD;
    delete process.env.SEED_ADMIN_PASSWORD;
    const testStore = new DataStore(dbPath);
    if (prevEnv !== undefined) process.env.SEED_ADMIN_PASSWORD = prevEnv;

    assert.equal(testStore.authenticate('admin', '1234').success, false);
    assert.equal(testStore.authenticate('staff1', '123').success, false);
    assert.equal(testStore.authenticate('user1', '123').success, false);

    const tooShort = testStore.saveUser(
      {
        username: 'shortpw',
        password: '123',
        role: 'Sale',
        name: 'Short PW',
        status: 'Active',
      },
      'admin'
    );
    assert.equal(tooShort.success, false);

    const strong = testStore.saveUser(
      {
        username: 'strongpw',
        password: 'StrongPassword!1',
        role: 'Sale',
        name: 'Strong PW',
        status: 'Active',
      },
      'admin'
    );
    assert.equal(strong.success, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

