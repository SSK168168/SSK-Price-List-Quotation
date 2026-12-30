import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { WebSocket } from 'ws';
import { startServer } from '../server.ts';
import { DataStore } from './store.ts';
import { SESSION_TOKEN_HEADER, signSessionToken } from './sessionToken.ts';

function createTempDbPath(dir: string): string {
  return path.join(dir, 'test-db.json');
}

test('Express API and WebSocket enforce signed sessions, per-Sale isolation, cascading owner assignment, and Super Admin-only notification delete', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ssk-ownership-test-'));
  const dbPath = createTempDbPath(tempDir);
  const secret = 'unit-test-session-secret-key-0123456789abcdef';
  const testStore = new DataStore(dbPath);

  // Create test accounts for Super Admin, Admin, Sale A, Sale B
  const saSave = testStore.saveUser({
    username: 'supertest',
    password: 'StrongPassword!1',
    role: 'Super Admin',
    name: 'Super Test',
    status: 'Active',
  }, 'system');
  assert.equal(saSave.success, true);

  const adminSave = testStore.saveUser({
    username: 'admintest',
    password: 'StrongPassword!2',
    role: 'Admin',
    name: 'Admin Test',
    status: 'Active',
  }, 'supertest');
  assert.equal(adminSave.success, true);

  const saleASave = testStore.saveUser({
    username: 'salea',
    password: 'StrongPassword!3',
    role: 'Sale',
    name: 'Sale A',
    status: 'Active',
  }, 'supertest');
  assert.equal(saleASave.success, true);

  const saleBSave = testStore.saveUser({
    username: 'saleb',
    password: 'StrongPassword!4',
    role: 'Sale',
    name: 'Sale B',
    status: 'Active',
  }, 'supertest');
  assert.equal(saleBSave.success, true);

  const running = await startServer({
    store: testStore,
    port: 0,
    sessionSecret: secret,
    disableVite: true,
    disableBackgroundSync: true,
    gasMirrorUrl: null,
  });

  try {
    const addr = running.server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;
    const wsBaseUrl = `ws://127.0.0.1:${addr.port}/ws`;

    // 1. Login returns signed sessionToken
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'salea', password: 'StrongPassword!3' }),
    });
    assert.equal(loginRes.status, 200);
    const loginJson = (await loginRes.json()) as { success: boolean; sessionToken?: string };
    assert.equal(loginJson.success, true);
    assert.ok(loginJson.sessionToken && loginJson.sessionToken.startsWith('ssk1.'));

    const saToken = signSessionToken({ username: 'supertest', role: 'Super Admin', secret }).token;
    const adminToken = signSessionToken({ username: 'admintest', role: 'Admin', secret }).token;
    const saleAToken = loginJson.sessionToken;
    const saleBToken = signSessionToken({ username: 'saleb', role: 'Sale', secret }).token;

    // 2. Forged x-username header without signed token is rejected with 401
    const spoofedRes = await fetch(`${baseUrl}/api/sync`, {
      headers: { 'x-username': 'supertest' },
    });
    assert.equal(spoofedRes.status, 401);

    // 3. Seed customers: Sale A creates custA, Sale B creates custB, Admin creates legacy unowned custLegacy
    const custARes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [SESSION_TOKEN_HEADER]: saleAToken },
      body: JSON.stringify({ code: 'CA-01', name: 'Customer A', paymentTerm: '30' }),
    });
    assert.equal(custARes.status, 200);
    const custA = ((await custARes.json()) as { customer: { id: string; code: string; ownerUsername?: string } }).customer;
    assert.equal(custA.ownerUsername, 'salea');

    const custBRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [SESSION_TOKEN_HEADER]: saleBToken },
      body: JSON.stringify({ code: 'CB-01', name: 'Customer B', paymentTerm: '30' }),
    });
    assert.equal(custBRes.status, 200);
    const custB = ((await custBRes.json()) as { customer: { id: string; code: string; ownerUsername?: string } }).customer;
    assert.equal(custB.ownerUsername, 'saleb');

    const custLegacyRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [SESSION_TOKEN_HEADER]: adminToken },
      body: JSON.stringify({ code: 'CL-01', name: 'Customer Legacy', paymentTerm: '30', ownerUsername: '' }),
    });
    assert.equal(custLegacyRes.status, 200);
    const custLegacy = ((await custLegacyRes.json()) as { customer: { id: string; code: string; ownerUsername?: string } }).customer;

    // 4. Create quotations for Sale A and Sale B
    const quoteARes = await fetch(`${baseUrl}/api/quotations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [SESSION_TOKEN_HEADER]: saleAToken },
      body: JSON.stringify({
        quoteNumber: 'QT-SA-01',
        date: '2026-12-26',
        customerId: custA.code,
        customerName: 'Customer A',
        items: [{ id: 'i1', productId: 'p1', code: '01', name: 'Item A', pkg: '1', unit: 'pcs', basePrice: 100, customPrice: 100, qty: 1, customDiscount: '', itemDiscVal: 0, statusMode: 'normal', includeCash: false, cashPercent: '', note: '' }],
        includeVat: false,
        expectNew: true,
      }),
    });
    assert.equal(quoteARes.status, 200);

    const quoteBRes = await fetch(`${baseUrl}/api/quotations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [SESSION_TOKEN_HEADER]: saleBToken },
      body: JSON.stringify({
        quoteNumber: 'QT-SB-01',
        date: '2026-12-26',
        customerId: custB.code,
        customerName: 'Customer B',
        items: [{ id: 'i2', productId: 'p1', code: '01', name: 'Item B', pkg: '1', unit: 'pcs', basePrice: 200, customPrice: 200, qty: 1, customDiscount: '', itemDiscVal: 0, statusMode: 'normal', includeCash: false, cashPercent: '', note: '' }],
        includeVat: false,
        expectNew: true,
      }),
    });
    assert.equal(quoteBRes.status, 200);

    // 5. Sale A sync only shows Sale A's records (never Sale B or legacy unowned)
    const syncARes = await fetch(`${baseUrl}/api/sync`, {
      headers: { [SESSION_TOKEN_HEADER]: saleAToken },
    });
    assert.equal(syncARes.status, 200);
    const syncA = (await syncARes.json()) as {
      customers: Array<{ code: string }>;
      quotations: Array<{ quoteNumber: string }>;
      assignableUsers?: unknown[];
    };
    assert.deepEqual(syncA.customers.map((c) => c.code), ['CA-01']);
    assert.deepEqual(syncA.quotations.map((q) => q.quoteNumber), ['QT-SA-01']);
    assert.equal(syncA.assignableUsers, undefined);

    // 6. Direct ID access to Sale B's customer/quotation by Sale A is forbidden (403)
    const directCustB = await fetch(`${baseUrl}/api/customers/${custB.id}`, {
      headers: { [SESSION_TOKEN_HEADER]: saleAToken },
    });
    assert.equal(directCustB.status, 403);

    const directQuoteB = await fetch(`${baseUrl}/api/quotations/QT-SB-01`, {
      headers: { [SESSION_TOKEN_HEADER]: saleAToken },
    });
    assert.equal(directQuoteB.status, 403);

    const directLegacy = await fetch(`${baseUrl}/api/customers/${custLegacy.id}`, {
      headers: { [SESSION_TOKEN_HEADER]: saleAToken },
    });
    assert.equal(directLegacy.status, 403);

    // 7. Sale A cannot delete Sale B's quotation (403), CAN delete own quotation (200)
    const delBByA = await fetch(`${baseUrl}/api/quotations/QT-SB-01`, {
      method: 'DELETE',
      headers: { [SESSION_TOKEN_HEADER]: saleAToken },
    });
    assert.equal(delBByA.status, 403);

    const delAByA = await fetch(`${baseUrl}/api/quotations/QT-SA-01`, {
      method: 'DELETE',
      headers: { [SESSION_TOKEN_HEADER]: saleAToken },
    });
    assert.equal(delAByA.status, 200);

    // Verify audit log recorded Sale A's quotation deletion
    const auditLogs = testStore.getAuditLogs();
    assert.ok(auditLogs.some((e) => e.category === 'quotation_delete' && e.targetId === 'QT-SA-01' && e.actorUsername === 'salea'));

    // 8. Admin creates a backorder for custLegacy; bulk assign custLegacy -> salea moves customer & backorder
    const boRes = await fetch(`${baseUrl}/api/backorders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [SESSION_TOKEN_HEADER]: adminToken },
      body: JSON.stringify({
        id: 'BO-LEG-01',
        date: '2026-12-26',
        poNumber: 'PO-LEG-1',
        customerId: custLegacy.code,
        customerName: 'Customer Legacy',
        items: [{ id: 'bi1', productId: 'p1', code: '01', name: 'Item L', pkg: '1', unit: 'pcs', basePrice: 50, customPrice: 50, qty: 2, customDiscount: '', itemDiscVal: 0, statusMode: 'normal', includeCash: false, cashPercent: '', note: '' }],
      }),
    });
    assert.equal(boRes.status, 200);

    const assignRes = await fetch(`${baseUrl}/api/customers/bulk-assign-owner`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [SESSION_TOKEN_HEADER]: adminToken },
      body: JSON.stringify({ customerIds: [custLegacy.id], ownerUsername: 'salea' }),
    });
    assert.equal(assignRes.status, 200);
    const assignJson = (await assignRes.json()) as { assignedCount: number; updatedBackordersCount: number };
    assert.equal(assignJson.assignedCount, 1);
    assert.equal(assignJson.updatedBackordersCount, 1);

    const syncAAfter = await fetch(`${baseUrl}/api/sync`, {
      headers: { [SESSION_TOKEN_HEADER]: saleAToken },
    });
    const syncAAfterJson = (await syncAAfter.json()) as {
      customers: Array<{ code: string }>;
      backorders: Array<{ id: string }>;
    };
    assert.ok(syncAAfterJson.customers.some((c) => c.code === 'CL-01'));
    assert.ok(syncAAfterJson.backorders.some((b) => b.id === 'BO-LEG-01'));

    // 9. Notification delete/clear is Super Admin ONLY
    const firstNotifId = testStore.getSnapshot().notifications[0]?.id;
    assert.ok(firstNotifId);

    const delNotifSale = await fetch(`${baseUrl}/api/notifications/${firstNotifId}`, {
      method: 'DELETE',
      headers: { [SESSION_TOKEN_HEADER]: saleAToken },
    });
    assert.equal(delNotifSale.status, 403);

    const delNotifAdmin = await fetch(`${baseUrl}/api/notifications/${firstNotifId}`, {
      method: 'DELETE',
      headers: { [SESSION_TOKEN_HEADER]: adminToken },
    });
    assert.equal(delNotifAdmin.status, 403);

    const clearNotifAdmin = await fetch(`${baseUrl}/api/notifications`, {
      method: 'DELETE',
      headers: { [SESSION_TOKEN_HEADER]: adminToken },
    });
    assert.equal(clearNotifAdmin.status, 403);

    const delNotifSuper = await fetch(`${baseUrl}/api/notifications/${firstNotifId}`, {
      method: 'DELETE',
      headers: { [SESSION_TOKEN_HEADER]: saToken },
    });
    assert.equal(delNotifSuper.status, 200);

    // 10. WebSocket rejects unauthenticated / query-string-only connections and authenticates via first auth frame
    const badCloseCode = await new Promise<number>((resolve) => {
      const ws = new WebSocket(`${wsBaseUrl}?username=supertest&role=Super%20Admin`);
      ws.on('open', () => {
        ws.send(JSON.stringify({ type: 'ping' }));
      });
      ws.on('close', (code) => resolve(code));
      ws.on('error', () => undefined);
    });
    assert.equal(badCloseCode, 4001);

    const queryTokenOnlyCloseCode = await new Promise<number>((resolve) => {
      const ws = new WebSocket(`${wsBaseUrl}?token=${encodeURIComponent(saleBToken)}`);
      ws.on('open', () => {
        ws.send(JSON.stringify({ type: 'not-auth' }));
      });
      ws.on('close', (code) => resolve(code));
      ws.on('error', () => undefined);
    });
    assert.equal(queryTokenOnlyCloseCode, 4001);

    const wsSnapshot = await new Promise<{ customers: Array<{ code: string }> }>((resolve, reject) => {
      const ws = new WebSocket(wsBaseUrl);
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error('WS snapshot timeout'));
      }, 4000);
      ws.on('open', () => {
        ws.send(JSON.stringify({ type: 'auth', token: saleBToken }));
      });
      ws.on('message', (data) => {
        const msg = JSON.parse(String(data)) as { type: string; payload?: { customers?: Array<{ code: string }> } };
        if (msg.type === 'snapshot' && msg.payload?.customers) {
          clearTimeout(timer);
          ws.close();
          resolve({ customers: msg.payload.customers });
        }
      });
      ws.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
    assert.deepEqual(wsSnapshot.customers.map((c) => c.code), ['CB-01']);

    // 11. Owner filter API enforcement: Super Admin & Admin can filter; Sale is strictly forbidden (403)
    const custUnassignedRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [SESSION_TOKEN_HEADER]: saToken },
      body: JSON.stringify({ code: 'CU-01', name: 'Unassigned Shop', paymentTerm: '30', ownerUsername: '' }),
    });
    assert.equal(custUnassignedRes.status, 200);

    const totalInStore = testStore.getSnapshot().customers.length;
    const saFilterAll = await fetch(`${baseUrl}/api/customers?owner=all`, {
      headers: { [SESSION_TOKEN_HEADER]: saToken },
    });
    assert.equal(saFilterAll.status, 200);
    const saFilterAllJson = (await saFilterAll.json()) as { customers: Array<{ code: string }> };
    assert.equal(saFilterAllJson.customers.length, totalInStore);

    const adminFilterUnassigned = await fetch(`${baseUrl}/api/customers?owner=__unassigned__`, {
      headers: { [SESSION_TOKEN_HEADER]: adminToken },
    });
    assert.equal(adminFilterUnassigned.status, 200);
    const adminFilterUnassignedJson = (await adminFilterUnassigned.json()) as {
      customers: Array<{ code: string; ownerUsername?: string }>;
    };
    assert.ok(adminFilterUnassignedJson.customers.some((c) => c.code === 'CU-01'));
    assert.ok(adminFilterUnassignedJson.customers.every((c) => !String(c.ownerUsername || '').trim()));

    const adminFilterSaleB = await fetch(`${baseUrl}/api/customers?owner=SALEB`, {
      headers: { [SESSION_TOKEN_HEADER]: adminToken },
    });
    assert.equal(adminFilterSaleB.status, 200);
    const adminFilterSaleBJson = (await adminFilterSaleB.json()) as { customers: Array<{ code: string }> };
    assert.deepEqual(adminFilterSaleBJson.customers.map((c) => c.code), ['CB-01']);

    // Display name must not match
    const adminFilterByName = await fetch(`${baseUrl}/api/customers?owner=${encodeURIComponent('Sale B')}`, {
      headers: { [SESSION_TOKEN_HEADER]: adminToken },
    });
    assert.equal(adminFilterByName.status, 200);
    const adminFilterByNameJson = (await adminFilterByName.json()) as { customers: Array<{ code: string }> };
    assert.deepEqual(adminFilterByNameJson.customers, []);

    // Sale calling GET /api/customers without ?owner= sees only own customers
    const saleAListRes = await fetch(`${baseUrl}/api/customers`, {
      headers: { [SESSION_TOKEN_HEADER]: saleAToken },
    });
    assert.equal(saleAListRes.status, 200);
    const saleAListJson = (await saleAListRes.json()) as { customers: Array<{ code: string }> };
    assert.deepEqual(saleAListJson.customers.map((c) => c.code).sort(), ['CA-01', 'CL-01']);

    // Sale attempting ?owner= on /api/customers or /api/sync is rejected with 403
    const saleFilterCustRes = await fetch(`${baseUrl}/api/customers?owner=saleb`, {
      headers: { [SESSION_TOKEN_HEADER]: saleAToken },
    });
    assert.equal(saleFilterCustRes.status, 403);

    const saleFilterSyncRes = await fetch(`${baseUrl}/api/sync?owner=__unassigned__`, {
      headers: { [SESSION_TOKEN_HEADER]: saleAToken },
    });
    assert.equal(saleFilterSyncRes.status, 403);

    // 12. Editing a customer's ownerUsername cascades quotations & backorders (assign -> clear -> reject unknown)
    const editQuoteRes = await fetch(`${baseUrl}/api/quotations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [SESSION_TOKEN_HEADER]: saleAToken },
      body: JSON.stringify({
        quoteNumber: 'QT-MOV-01',
        date: '2026-12-27',
        customerId: custLegacy.code,
        customerName: 'Customer Legacy',
        items: [{ id: 'mi1', productId: 'p1', code: '01', name: 'Item M', pkg: '1', unit: 'pcs', basePrice: 100, customPrice: 100, qty: 1, customDiscount: '', itemDiscVal: 0, statusMode: 'normal', includeCash: false, cashPercent: '', note: '' }],
        includeVat: false,
        expectNew: true,
      }),
    });
    assert.equal(editQuoteRes.status, 200);

    const adminQuoteRes = await fetch(`${baseUrl}/api/quotations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [SESSION_TOKEN_HEADER]: adminToken },
      body: JSON.stringify({
        quoteNumber: 'QT-ADM-01',
        date: '2026-12-27',
        customerId: custLegacy.code,
        customerName: 'Customer Legacy',
        items: [{ id: 'mi2', productId: 'p1', code: '01', name: 'Item M2', pkg: '1', unit: 'pcs', basePrice: 150, customPrice: 150, qty: 1, customDiscount: '', itemDiscVal: 0, statusMode: 'normal', includeCash: false, cashPercent: '', note: '' }],
        includeVat: false,
        expectNew: true,
      }),
    });
    assert.equal(adminQuoteRes.status, 200);

    // Editing non-owner field does not flag ownerChanged
    const phoneOnlyRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [SESSION_TOKEN_HEADER]: adminToken },
      body: JSON.stringify({
        id: custLegacy.id,
        code: custLegacy.code,
        name: 'Customer Legacy',
        phone: '081-000-1111',
        ownerUsername: 'salea',
      }),
    });
    assert.equal(phoneOnlyRes.status, 200);
    const phoneOnlyJson = (await phoneOnlyRes.json()) as { ownerChanged?: boolean };
    assert.equal(Boolean(phoneOnlyJson.ownerChanged), false);

    // Unknown non-empty ownerUsername is rejected with 400 (no silent blanking)
    const badOwnerRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [SESSION_TOKEN_HEADER]: adminToken },
      body: JSON.stringify({
        id: custLegacy.id,
        code: custLegacy.code,
        name: 'Customer Legacy',
        ownerUsername: 'nonexistent_sale',
      }),
    });
    assert.equal(badOwnerRes.status, 400);

    // Admin reassigns custLegacy from salea -> saleb via edit customer form (POST /api/customers)
    const reassignRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [SESSION_TOKEN_HEADER]: adminToken },
      body: JSON.stringify({
        id: custLegacy.id,
        code: custLegacy.code,
        name: 'Customer Legacy',
        ownerUsername: 'SALEB',
      }),
    });
    assert.equal(reassignRes.status, 200);
    const reassignJson = (await reassignRes.json()) as {
      customer: { ownerUsername?: string };
      ownerChanged?: boolean;
      updatedQuotationsCount?: number;
      updatedBackordersCount?: number;
      quotations?: Array<{ quoteNumber: string; ownerUsername?: string }>;
      backorders?: Array<{ id: string; ownerUsername?: string }>;
    };
    assert.equal(reassignJson.customer.ownerUsername, 'saleb');
    assert.equal(reassignJson.ownerChanged, true);
    assert.equal(reassignJson.updatedQuotationsCount, 2);
    assert.equal(reassignJson.updatedBackordersCount, 1);
    assert.equal(
      reassignJson.quotations?.find((q) => q.quoteNumber === 'QT-MOV-01')?.ownerUsername,
      'saleb'
    );
    assert.equal(
      reassignJson.quotations?.find((q) => q.quoteNumber === 'QT-ADM-01')?.ownerUsername,
      'saleb'
    );
    assert.equal(
      reassignJson.backorders?.find((b) => b.id === 'BO-LEG-01')?.ownerUsername,
      'saleb'
    );

    // Sale B now sees the moved customer, both quotations, and backorder; Sale A loses customer, admin-created quote, and backorder
    const syncBAfterMove = (await (
      await fetch(`${baseUrl}/api/sync`, { headers: { [SESSION_TOKEN_HEADER]: saleBToken } })
    ).json()) as {
      customers: Array<{ code: string }>;
      quotations: Array<{ quoteNumber: string }>;
      backorders: Array<{ id: string }>;
    };
    assert.ok(syncBAfterMove.customers.some((c) => c.code === 'CL-01'));
    assert.ok(syncBAfterMove.quotations.some((q) => q.quoteNumber === 'QT-MOV-01'));
    assert.ok(syncBAfterMove.quotations.some((q) => q.quoteNumber === 'QT-ADM-01'));
    assert.ok(syncBAfterMove.backorders.some((b) => b.id === 'BO-LEG-01'));

    const syncAAfterMove = (await (
      await fetch(`${baseUrl}/api/sync`, { headers: { [SESSION_TOKEN_HEADER]: saleAToken } })
    ).json()) as {
      customers: Array<{ code: string }>;
      quotations: Array<{ quoteNumber: string }>;
      backorders: Array<{ id: string }>;
    };
    assert.equal(syncAAfterMove.customers.some((c) => c.code === 'CL-01'), false);
    assert.equal(syncAAfterMove.quotations.some((q) => q.quoteNumber === 'QT-ADM-01'), false);
    // Sale A retains view access to QT-MOV-01 because createdBy === 'salea' (existing RBAC contract)
    assert.equal(syncAAfterMove.quotations.some((q) => q.quoteNumber === 'QT-MOV-01'), true);
    assert.equal(syncAAfterMove.backorders.some((b) => b.id === 'BO-LEG-01'), false);

    // Admin clears ownerUsername to empty string -> cascades clearing to quotations & backorder
    const clearOwnerRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [SESSION_TOKEN_HEADER]: adminToken },
      body: JSON.stringify({
        id: custLegacy.id,
        code: custLegacy.code,
        name: 'Customer Legacy',
        ownerUsername: '',
      }),
    });
    assert.equal(clearOwnerRes.status, 200);
    const clearOwnerJson = (await clearOwnerRes.json()) as {
      customer: { ownerUsername?: string };
      ownerChanged?: boolean;
      updatedQuotationsCount?: number;
      updatedBackordersCount?: number;
      quotations?: Array<{ quoteNumber: string; ownerUsername?: string }>;
      backorders?: Array<{ id: string; ownerUsername?: string }>;
    };
    assert.equal(clearOwnerJson.customer.ownerUsername, undefined);
    assert.equal(clearOwnerJson.ownerChanged, true);
    assert.equal(clearOwnerJson.updatedQuotationsCount, 2);
    assert.equal(clearOwnerJson.updatedBackordersCount, 1);
    assert.equal(
      clearOwnerJson.quotations?.find((q) => q.quoteNumber === 'QT-MOV-01')?.ownerUsername,
      undefined
    );
    assert.equal(
      clearOwnerJson.quotations?.find((q) => q.quoteNumber === 'QT-ADM-01')?.ownerUsername,
      undefined
    );
    assert.equal(
      clearOwnerJson.backorders?.find((b) => b.id === 'BO-LEG-01')?.ownerUsername,
      undefined
    );

    // 13. Customer field sync into existing quotations (fill_and_changed / overwrite / none)
    const syncSeedCustRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [SESSION_TOKEN_HEADER]: adminToken },
      body: JSON.stringify({
        code: 'SYNC-01',
        name: 'Sync Shop Old',
        branch: 'HQ',
        address: 'Old Address',
        taxId: '',
        phone: '',
        shipping: '',
        paymentTerm: '30',
        ownerUsername: 'salea',
      }),
    });
    assert.equal(syncSeedCustRes.status, 200);
    const syncCust = ((await syncSeedCustRes.json()) as { customer: { id: string; code: string } }).customer;

    const syncQuoteRes = await fetch(`${baseUrl}/api/quotations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [SESSION_TOKEN_HEADER]: adminToken },
      body: JSON.stringify({
        quoteNumber: 'QT-SYNC-01',
        date: '2026-12-27',
        customerId: syncCust.code,
        customerName: 'Custom Quote Name',
        customerAddress: 'Old Address',
        customerTaxId: '-',
        customerContact: '',
        customerShipping: '',
        paymentTerm: '90',
        items: [{ id: 'si1', productId: 'p1', code: '01', name: 'Item S', pkg: '1', unit: 'pcs', basePrice: 100, customPrice: 100, qty: 1, customDiscount: '', itemDiscVal: 0, statusMode: 'normal', includeCash: false, cashPercent: '', note: '' }],
        includeVat: true,
        expectNew: true,
      }),
    });
    assert.equal(syncQuoteRes.status, 200);

    // Restore customer directory baseline with mode='none' (since saving a quote auto-upserts customer)
    const resetCustRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [SESSION_TOKEN_HEADER]: adminToken },
      body: JSON.stringify({
        id: syncCust.id,
        code: syncCust.code,
        name: 'Sync Shop Old',
        branch: 'HQ',
        address: 'Old Address',
        taxId: '',
        phone: '',
        shipping: '',
        paymentTerm: '30',
        ownerUsername: 'salea',
        syncQuotationsMode: 'none',
      }),
    });
    assert.equal(resetCustRes.status, 200);

    // fill_and_changed fills blanks and updates changed address, preserves custom name & term
    const fillRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [SESSION_TOKEN_HEADER]: adminToken },
      body: JSON.stringify({
        id: syncCust.id,
        code: syncCust.code,
        name: 'Sync Shop New',
        branch: 'HQ',
        address: 'New Address 99',
        taxId: '0123456789012',
        phone: '089-000-1111',
        shipping: 'Kerry',
        paymentTerm: '60',
        ownerUsername: 'salea',
        syncQuotationsMode: 'fill_and_changed',
      }),
    });
    assert.equal(fillRes.status, 200);
    const fillJson = (await fillRes.json()) as {
      syncedQuotationsCount?: number;
      quotations?: Array<{
        quoteNumber: string;
        customerName: string;
        customerAddress: string;
        customerTaxId: string;
        customerContact: string;
        customerShipping: string;
        paymentTerm: string;
      }>;
    };
    assert.equal(fillJson.syncedQuotationsCount, 1);
    const filledQuote = fillJson.quotations?.find((q) => q.quoteNumber === 'QT-SYNC-01');
    assert.ok(filledQuote);
    assert.equal(filledQuote.customerName, 'Custom Quote Name');
    assert.equal(filledQuote.customerAddress, 'New Address 99');
    assert.equal(filledQuote.customerTaxId, '0123456789012');
    assert.equal(filledQuote.customerContact, '089-000-1111');
    assert.equal(filledQuote.customerShipping, 'Kerry');
    assert.equal(filledQuote.paymentTerm, '90');

    // none leaves quotation untouched even if customer changes
    const noneRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [SESSION_TOKEN_HEADER]: adminToken },
      body: JSON.stringify({
        id: syncCust.id,
        code: syncCust.code,
        name: 'Sync Shop Final',
        branch: 'HQ',
        address: 'Ignored Address',
        taxId: '0123456789012',
        phone: '089-000-1111',
        shipping: 'Kerry',
        paymentTerm: '60',
        ownerUsername: 'salea',
        syncQuotationsMode: 'none',
      }),
    });
    assert.equal(noneRes.status, 200);
    const noneJson = (await noneRes.json()) as { syncedQuotationsCount?: number };
    assert.equal(noneJson.syncedQuotationsCount || 0, 0);
    const afterNoneQuote = testStore.getSnapshot().quotations.find((q) => q.quoteNumber === 'QT-SYNC-01');
    assert.equal(afterNoneQuote?.customerAddress, 'New Address 99');

    // overwrite updates differing fields even when customer row itself doesn't change
    const overwriteRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [SESSION_TOKEN_HEADER]: adminToken },
      body: JSON.stringify({
        id: syncCust.id,
        code: syncCust.code,
        name: 'Sync Shop Final',
        branch: 'HQ',
        address: 'Ignored Address',
        taxId: '0123456789012',
        phone: '089-000-1111',
        shipping: 'Kerry',
        paymentTerm: '60',
        ownerUsername: 'salea',
        syncQuotationsMode: 'overwrite',
      }),
    });
    assert.equal(overwriteRes.status, 200);
    const overwriteJson = (await overwriteRes.json()) as {
      syncedQuotationsCount?: number;
      quotations?: Array<{
        quoteNumber: string;
        customerName: string;
        customerAddress: string;
        paymentTerm: string;
      }>;
    };
    assert.equal(overwriteJson.syncedQuotationsCount, 1);
    const overwrittenQuote = overwriteJson.quotations?.find((q) => q.quoteNumber === 'QT-SYNC-01');
    assert.equal(overwrittenQuote?.customerName, 'Sync Shop Final');
    assert.equal(overwrittenQuote?.customerAddress, 'Ignored Address');
    assert.equal(overwrittenQuote?.paymentTerm, '60');
  } finally {
    await running.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Session security: HttpOnly cookie login, stripped user passwords, and tokenVersion revocation on password/role change', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ssk-session-sec-test-'));
  const dbPath = createTempDbPath(tempDir);
  const testStore = new DataStore(dbPath);
  testStore.saveUser(
    { username: 'supertest', password: 'StrongPass!1', role: 'Super Admin', name: 'Super Test', status: 'Active' },
    'system'
  );
  testStore.saveUser(
    { username: 'saleA', password: 'StrongPass!3', role: 'Sale', name: 'Sale A', status: 'Active' },
    'supertest'
  );

  const running = await startServer({
    store: testStore,
    port: 0,
    sessionSecret: 'test-session-secret-0123456789abcdef',
    disableVite: true,
    disableBackgroundSync: true,
    gasMirrorUrl: null,
  });

  try {
    const addr = running.server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;
    const wsBaseUrl = `ws://127.0.0.1:${addr.port}/ws`;

    // 1. Login sets HttpOnly cookie, emits security headers, and omits password
    const adminLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'supertest', password: 'StrongPass!1' }),
    });
    assert.equal(adminLoginRes.status, 200);
    assert.equal(adminLoginRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(adminLoginRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    const setCookieHeader = adminLoginRes.headers.get('set-cookie') || '';
    assert.ok(setCookieHeader.includes('ssk_session='), 'expected HttpOnly session cookie');
    assert.ok(setCookieHeader.includes('HttpOnly'), 'expected HttpOnly attribute');
    assert.ok(setCookieHeader.includes('SameSite=Lax'), 'expected SameSite=Lax attribute');
    const adminLoginJson = (await adminLoginRes.json()) as {
      sessionToken: string;
      user: Record<string, unknown>;
    };
    assert.equal('password' in adminLoginJson.user, false);

    // 1b. Non-upload route rejects > 2mb JSON body (P3-PERF-01)
    const oversizedLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'supertest', password: 'x'.repeat(2_500_000) }),
    });
    assert.equal(oversizedLoginRes.status, 413);

    // 1c. /api/sync/status is accessible to Super Admin
    const statusAdminRes = await fetch(`${baseUrl}/api/sync/status`, {
      headers: { [SESSION_TOKEN_HEADER]: adminLoginJson.sessionToken },
    });
    assert.equal(statusAdminRes.status, 200);

    // 2. Cookie-authenticated GET works without x-session-token header
    const cookiePair = setCookieHeader.split(';')[0];
    const cookieSyncRes = await fetch(`${baseUrl}/api/sync`, {
      headers: { cookie: cookiePair },
    });
    assert.equal(cookieSyncRes.status, 200);

    // 3. SaleA logs in and opens WebSocket
    const saleLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'saleA', password: 'StrongPass!3' }),
    });
    assert.equal(saleLoginRes.status, 200);
    const saleStatusRes = await fetch(`${baseUrl}/api/sync/status`, {
      headers: { [SESSION_TOKEN_HEADER]: (await saleLoginRes.clone().json() as { sessionToken: string }).sessionToken },
    });
    assert.equal(saleStatusRes.status, 403);
    const saleLoginJson = (await saleLoginRes.json()) as {
      sessionToken: string;
      user: { id: string; username: string };
    };
    const oldSaleToken = saleLoginJson.sessionToken;

    const wsClosedPromise = new Promise<number>((resolve, reject) => {
      const ws = new WebSocket(wsBaseUrl);
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error('Expected WS close after password change'));
      }, 4000);
      ws.on('open', () => {
        ws.send(JSON.stringify({ type: 'auth', token: oldSaleToken, skipSnapshot: true }));
      });
      ws.on('message', async (raw) => {
        const msg = JSON.parse(String(raw)) as { type: string };
        if (msg.type === 'presence:updated') {
          // 4. Super Admin resets SaleA password -> must revoke oldSaleToken & close WS 4001
          const updateRes = await fetch(`${baseUrl}/api/users`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              [SESSION_TOKEN_HEADER]: adminLoginJson.sessionToken,
            },
            body: JSON.stringify({
              id: saleLoginJson.user.id,
              username: 'saleA',
              name: 'Sale A',
              role: 'Sale',
              status: 'Active',
              password: 'new-strong-password',
            }),
          });
          assert.equal(updateRes.status, 200);
          const updateJson = (await updateRes.json()) as {
            user: Record<string, unknown>;
            users: Array<Record<string, unknown>>;
          };
          assert.equal('password' in updateJson.user, false);
          assert.equal(updateJson.users.some((u) => 'password' in u), false);
        }
      });
      ws.on('close', (code) => {
        clearTimeout(timer);
        resolve(code);
      });
      ws.on('error', () => undefined);
    });

    const closeCode = await wsClosedPromise;
    assert.equal(closeCode, 4001);

    // 5. Old token must now be rejected with 401
    const oldTokenRes = await fetch(`${baseUrl}/api/customers`, {
      headers: { [SESSION_TOKEN_HEADER]: oldSaleToken },
    });
    assert.equal(oldTokenRes.status, 401);
  } finally {
    await running.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('WebSocket heartbeat terminates unresponsive sockets and /api/sync reflects updated onlineUsers across cache hits', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ssk-ws-heartbeat-test-'));
  const dbPath = createTempDbPath(tempDir);
  const secret = 'ws-heartbeat-secret-key-0123456789abcdef';
  const testStore = new DataStore(dbPath);

  assert.equal(
    testStore.saveUser(
      {
        username: 'adminhb',
        password: 'StrongPassword!1',
        role: 'Super Admin',
        name: 'Admin HB',
        status: 'Active',
      },
      'system'
    ).success,
    true
  );

  const running = await startServer({
    store: testStore,
    port: 0,
    sessionSecret: secret,
    disableVite: true,
    disableBackgroundSync: true,
    gasMirrorUrl: null,
    wsHeartbeatIntervalMs: 80,
  });

  try {
    const addr = running.server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;
    const wsBaseUrl = `ws://127.0.0.1:${addr.port}/ws`;
    const token = signSessionToken({ username: 'adminhb', role: 'Super Admin', secret }).token;

    // /api/sync before socket connects -> onlineUsers empty
    const syncBefore = await fetch(`${baseUrl}/api/sync`, {
      headers: { [SESSION_TOKEN_HEADER]: token },
    });
    assert.equal(syncBefore.status, 200);
    const jsonBefore = (await syncBefore.json()) as {
      success: boolean;
      onlineUsers: Array<{ username: string }>;
    };
    assert.equal(jsonBefore.success, true);
    assert.equal(jsonBefore.onlineUsers.length, 0);

    // Connect a WS client that disables autoPong (`autoPong: false`)
    const deadWs = new WebSocket(wsBaseUrl, { perMessageDeflate: false, autoPong: false } as unknown as WebSocket.ClientOptions);

    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('WS open timeout')), 3000);
      deadWs.on('open', () => {
        deadWs.send(JSON.stringify({ type: 'auth', token, skipSnapshot: true }));
      });
      deadWs.on('message', () => {
        clearTimeout(t);
        resolve();
      });
    });

    // While connected, /api/sync prefix cache should splice current onlineUsers without invalidating products cache
    const syncOnline = await fetch(`${baseUrl}/api/sync`, {
      headers: { [SESSION_TOKEN_HEADER]: token },
    });
    assert.equal(syncOnline.status, 200);
    const jsonOnline = (await syncOnline.json()) as {
      onlineUsers: Array<{ username: string }>;
    };
    assert.deepEqual(
      jsonOnline.onlineUsers.map((u) => u.username),
      ['adminhb']
    );

    // Because client refuses to answer ping with pong, server heartbeat should terminate it within ~250ms
    const closed = await new Promise<boolean>((resolve) => {
      const t = setTimeout(() => resolve(false), 2000);
      deadWs.on('close', () => {
        clearTimeout(t);
        resolve(true);
      });
    });
    assert.equal(closed, true);

    const syncAfterClose = await fetch(`${baseUrl}/api/sync`, {
      headers: { [SESSION_TOKEN_HEADER]: token },
    });
    assert.equal(syncAfterClose.status, 200);
    const jsonAfter = (await syncAfterClose.json()) as {
      onlineUsers: Array<{ username: string }>;
    };
    assert.equal(jsonAfter.onlineUsers.length, 0);
  } finally {
    await running.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Express API auto-renews valid tokens older than 1h and rejects expired, revoked, tokenVersion-mismatched, and inactive tokens', async () => {
  const { RENEWED_SESSION_TOKEN_HEADER, verifySessionToken } = await import('./sessionToken.ts');
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ssk-renew-api-'));
  const dbPath = path.join(tempDir, 'db.json');
  const store = new DataStore(dbPath);
  const secret = 'ssk-renew-test-secret-0123456789abcdef';
  const running = await startServer({
    store,
    port: 0,
    sessionSecret: secret,
    disableVite: true,
    disableBackgroundSync: true,
    gasMirrorUrl: null,
  });

  try {
    const addr = running.server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;
    const ONE_HOUR = 60 * 60 * 1000;
    const now = Date.now();

    store.saveUser(
      {
        username: 'renewuser',
        password: 'StrongPassword!1',
        role: 'Sale',
        name: 'Renew User',
        status: 'Active',
      },
      'admin'
    );
    const activeRecord = store.getSafeUserByUsername('renewuser')!;

    // 1. Fresh token (10 min old) -> 200 OK, NO renewal header
    const freshToken = signSessionToken({
      username: 'renewuser',
      role: 'Sale',
      tokenVersion: activeRecord.tokenVersion,
      nowMs: now - 10 * 60 * 1000,
      secret,
    }).token;
    const freshRes = await fetch(`${baseUrl}/api/sync`, {
      headers: { [SESSION_TOKEN_HEADER]: freshToken },
    });
    assert.equal(freshRes.status, 200);
    assert.equal(freshRes.headers.get(RENEWED_SESSION_TOKEN_HEADER), null);

    // 2. Token issued 2 hours ago -> 200 OK AND valid renewed token header
    const twoHourToken = signSessionToken({
      username: 'renewuser',
      role: 'Sale',
      tokenVersion: activeRecord.tokenVersion,
      nowMs: now - 2 * ONE_HOUR,
      secret,
    }).token;
    const renewRes = await fetch(`${baseUrl}/api/sync`, {
      headers: { [SESSION_TOKEN_HEADER]: twoHourToken },
    });
    assert.equal(renewRes.status, 200);
    const renewedHeader = renewRes.headers.get(RENEWED_SESSION_TOKEN_HEADER);
    assert.ok(renewedHeader && renewedHeader.startsWith('ssk1.'));
    assert.notEqual(renewedHeader, twoHourToken);
    const verifiedRenewed = verifySessionToken(renewedHeader, { secret });
    assert.equal(verifiedRenewed.valid, true);
    if (verifiedRenewed.valid) {
      assert.equal(verifiedRenewed.username, 'renewuser');
      assert.equal(verifiedRenewed.tokenVersion, activeRecord.tokenVersion);
    }

    // 3. Token issued 23 hours ago -> still valid and renewed
    const h23Token = signSessionToken({
      username: 'renewuser',
      role: 'Sale',
      tokenVersion: activeRecord.tokenVersion,
      nowMs: now - 23 * ONE_HOUR,
      secret,
    }).token;
    const h23Res = await fetch(`${baseUrl}/api/sync`, {
      headers: { [SESSION_TOKEN_HEADER]: h23Token },
    });
    assert.equal(h23Res.status, 200);
    assert.ok(h23Res.headers.get(RENEWED_SESSION_TOKEN_HEADER));

    // 4. Token issued 25 hours ago -> 401 and NO renewal header
    const h25Token = signSessionToken({
      username: 'renewuser',
      role: 'Sale',
      tokenVersion: activeRecord.tokenVersion,
      nowMs: now - 25 * ONE_HOUR,
      secret,
    }).token;
    const h25Res = await fetch(`${baseUrl}/api/sync`, {
      headers: { [SESSION_TOKEN_HEADER]: h25Token },
    });
    assert.equal(h25Res.status, 401);
    assert.equal(h25Res.headers.get(RENEWED_SESSION_TOKEN_HEADER), null);

    // 5. Logout revokes token -> subsequent call returns 401 and NO renewal header
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { [SESSION_TOKEN_HEADER]: renewedHeader },
    });
    assert.equal(logoutRes.status, 200);
    assert.equal(logoutRes.headers.get(RENEWED_SESSION_TOKEN_HEADER), null);
    const afterLogoutRes = await fetch(`${baseUrl}/api/sync`, {
      headers: { [SESSION_TOKEN_HEADER]: renewedHeader },
    });
    assert.equal(afterLogoutRes.status, 401);
    assert.equal(afterLogoutRes.headers.get(RENEWED_SESSION_TOKEN_HEADER), null);

    // 6. Password reset bumps tokenVersion -> old 2h token gets 401 and NO renewal header
    store.saveUser(
      {
        id: activeRecord.id,
        username: 'renewuser',
        password: 'NewStrongPassword!2',
        role: 'Sale',
        name: 'Renew User',
        status: 'Active',
      },
      'admin'
    );
    const mismatchRes = await fetch(`${baseUrl}/api/sync`, {
      headers: { [SESSION_TOKEN_HEADER]: twoHourToken },
    });
    assert.equal(mismatchRes.status, 401);
    assert.equal(mismatchRes.headers.get(RENEWED_SESSION_TOKEN_HEADER), null);

    // 7. Inactive account -> 401 and NO renewal header
    const updatedUser = store.getSafeUserByUsername('renewuser')!;
    const validBeforeDeactivate = signSessionToken({
      username: 'renewuser',
      role: 'Sale',
      tokenVersion: updatedUser.tokenVersion,
      nowMs: now - 2 * ONE_HOUR,
      secret,
    }).token;
    store.saveUser(
      {
        id: updatedUser.id,
        username: 'renewuser',
        role: 'Sale',
        name: 'Renew User',
        status: 'Inactive',
      },
      'admin'
    );
    const inactiveRes = await fetch(`${baseUrl}/api/sync`, {
      headers: { [SESSION_TOKEN_HEADER]: validBeforeDeactivate },
    });
    assert.equal(inactiveRes.status, 401);
    assert.equal(inactiveRes.headers.get(RENEWED_SESSION_TOKEN_HEADER), null);
  } finally {
    await running.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

