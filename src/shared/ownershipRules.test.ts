import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canDeleteNotificationsRole,
  canDeleteQuotation,
  canEditCustomer,
  canViewAuditLogEntry,
  canViewBackorder,
  canViewCustomer,
  canViewNotification,
  canViewQuotation,
  filterCustomersForActor,
  filterQuotationsForActor,
} from './ownershipRules.ts';
import type {
  AuditLogEntry,
  BackorderRecord,
  Customer,
  QuotationRecord,
  RealtimeNotification,
} from './types.ts';

const saleA = { username: 'saleA', role: 'Sale' as const };
const saleB = { username: 'saleB', role: 'Sale' as const };
const admin = { username: 'staff1', role: 'Admin' as const };
const superAdmin = { username: 'admin', role: 'Super Admin' as const };

const custA: Customer = {
  id: 'cust-a',
  code: 'CUST-A',
  name: 'Alpha Co',
  address: 'BKK',
  taxId: '1',
  phone: '081',
  shipping: 'EMS',
  paymentTerm: '30',
  ownerUsername: 'saleA',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const custB: Customer = {
  ...custA,
  id: 'cust-b',
  code: 'CUST-B',
  name: 'Beta Co',
  ownerUsername: 'saleB',
};

const custLegacy: Customer = {
  ...custA,
  id: 'cust-legacy',
  code: 'CUST-001',
  name: 'Legacy Co',
  ownerUsername: undefined,
};

const quoteA: QuotationRecord = {
  quoteNumber: 'QT6901001',
  date: '2026-01-01',
  customerId: 'CUST-A',
  customerName: 'Alpha Co',
  customerAddress: 'BKK',
  customerTaxId: '1',
  customerContact: '081',
  customerShipping: 'EMS',
  validDays: '30',
  paymentTerm: '30',
  note: '',
  includeVat: false,
  grandTotal: 1000,
  items: [],
  ownerUsername: 'saleA',
  createdBy: 'saleA',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const quoteAdminForSaleA: QuotationRecord = {
  ...quoteA,
  quoteNumber: 'QT6901002',
  ownerUsername: 'saleA',
  createdBy: 'staff1',
};

const quoteB: QuotationRecord = {
  ...quoteA,
  quoteNumber: 'QT6901003',
  customerId: 'CUST-B',
  customerName: 'Beta Co',
  ownerUsername: 'saleB',
  createdBy: 'saleB',
};

const quoteLegacy: QuotationRecord = {
  ...quoteA,
  quoteNumber: 'QT6901004',
  customerId: 'CUST-001',
  customerName: 'Legacy Co',
  ownerUsername: undefined,
  createdBy: undefined,
};

const backorderA: BackorderRecord = {
  id: 'bo-a',
  date: '2026-01-02',
  poNumber: 'PO-A',
  customerId: 'CUST-A',
  customerName: 'Alpha Co',
  customerAddress: 'BKK',
  customerShipping: 'EMS',
  grandTotal: 500,
  items: [],
  note: '',
  ownerUsername: 'saleA',
  updatedAt: '2026-01-02T00:00:00.000Z',
};

const backorderLegacy: BackorderRecord = {
  ...backorderA,
  id: 'bo-legacy',
  customerId: 'CUST-001',
  customerName: 'Legacy Co',
  ownerUsername: undefined,
};

test('Sale sees only own customers and never unowned legacy customers', () => {
  const customers = [custA, custB, custLegacy];
  assert.deepEqual(filterCustomersForActor(saleA, customers).map((c) => c.id), ['cust-a']);
  assert.deepEqual(filterCustomersForActor(saleB, customers).map((c) => c.id), ['cust-b']);
  assert.equal(filterCustomersForActor(admin, customers).length, 3);
  assert.equal(canViewCustomer(saleA, custLegacy), false);
  assert.equal(canEditCustomer(saleA, custB), false);
});

test('Sale sees and can delete only quotations of own customer or created by self', () => {
  const customers = [custA, custB, custLegacy];
  const quotes = [quoteA, quoteAdminForSaleA, quoteB, quoteLegacy];

  assert.deepEqual(
    filterQuotationsForActor(saleA, quotes, customers).map((q) => q.quoteNumber),
    ['QT6901001', 'QT6901002']
  );
  assert.equal(canViewQuotation(saleB, quoteA, customers), false);
  assert.equal(canDeleteQuotation(saleA, quoteA, customers), true);
  assert.equal(canDeleteQuotation(saleA, quoteAdminForSaleA, customers), true);
  assert.equal(canDeleteQuotation(saleA, quoteB, customers), false);
  assert.equal(canDeleteQuotation(saleA, quoteLegacy, customers), false);
});

test('Sale backorder visibility strictly follows owned customer only', () => {
  const customers = [custA, custB, custLegacy];
  assert.equal(canViewBackorder(saleA, backorderA, customers), true);
  assert.equal(canViewBackorder(saleB, backorderA, customers), false);
  assert.equal(canViewBackorder(saleA, backorderLegacy, customers), false);
  assert.equal(canViewBackorder(admin, backorderLegacy, customers), true);
});

test('Notification visibility scopes Sale to own record alerts + system/product announcements', () => {
  const context = {
    customers: [custA, custB],
    quotations: [quoteA, quoteB],
    backorders: [backorderA],
  };

  const sysNotif: RealtimeNotification = {
    id: 'n1',
    category: 'system',
    action: 'info',
    title: 'Sys',
    message: 'Announcement',
    actor: 'System',
    createdAt: '2026-01-01T00:00:00.000Z',
    readBy: [],
  };
  const quoteBNotif: RealtimeNotification = {
    ...sysNotif,
    id: 'n2',
    category: 'quotation',
    targetId: 'QT6901003',
  };
  const deletedQuoteANotif: RealtimeNotification = {
    ...sysNotif,
    id: 'n3',
    category: 'quotation',
    action: 'deleted',
    targetId: 'QT9999999',
    targetOwnerUsername: 'saleA',
    targetCreatedBy: 'saleA',
  };
  const userNotif: RealtimeNotification = {
    ...sysNotif,
    id: 'n4',
    category: 'user',
    targetId: 'user-2',
  };

  assert.equal(canViewNotification(saleA, sysNotif, context), true);
  assert.equal(canViewNotification(saleA, quoteBNotif, context), false);
  assert.equal(canViewNotification(saleA, deletedQuoteANotif, context), true);
  assert.equal(canViewNotification(saleB, deletedQuoteANotif, context), false);
  assert.equal(canViewNotification(saleA, userNotif, context), false);
  assert.equal(canViewNotification(admin, userNotif, context), true);
});

test('Only Super Admin can delete or clear notifications', () => {
  assert.equal(canDeleteNotificationsRole(superAdmin.role), true);
  assert.equal(canDeleteNotificationsRole(admin.role), false);
  assert.equal(canDeleteNotificationsRole(saleA.role), false);
});

test('Sale audit log filtering exposes own/product logs but hides Sale B logs', () => {
  const context = {
    customers: [custA, custB],
    quotations: [quoteA, quoteB],
    backorders: [backorderA],
  };
  const entryB: AuditLogEntry = {
    id: 'a1',
    category: 'quotation_delete',
    action: 'deleted',
    targetType: 'quotation',
    targetId: 'QT6901999',
    targetLabel: 'QT6901999',
    summary: 'deleted',
    actorUsername: 'saleB',
    actorName: 'Sale B',
    actorRole: 'Sale',
    before: { ownerUsername: 'saleB', createdBy: 'saleB', customerId: 'CUST-B' },
    createdAt: '2026-01-01T00:00:00.000Z',
  };
  assert.equal(canViewAuditLogEntry(saleA, entryB, context), false);
  assert.equal(canViewAuditLogEntry(saleB, entryB, context), true);
  assert.equal(canViewAuditLogEntry(admin, entryB, context), true);
});
