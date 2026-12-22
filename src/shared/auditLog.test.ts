import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBackorderDeleteAuditEntry,
  buildCustomerPaymentTermAuditEntry,
  buildPaymentTermAuditEntry,
  buildProductPriceAuditEntriesFromSheetDiff,
  buildProductPriceAuditEntry,
  buildQuotationDeleteAuditEntry,
  canDeleteAuditLogs,
  canViewAuditLogs,
  filterAuditLogs,
  MAX_AUDIT_LOG_ENTRIES,
  mergeAuditLogs,
  shouldShowAuditLogActor,
} from './auditLog.ts';
import type { BackorderRecord, Customer, Product, QuotationRecord } from './types.ts';

const baseProduct: Product = {
  id: 'p1',
  code: '01-01-1001',
  name: 'กลอนเหล็ก CR 4"',
  pkg: '1 : 20',
  unit: 'โหล',
  price: 100,
  discount: '10%',
  cashPercent: '3%',
  note: '-',
  category: 'HARDWARE',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

test('canViewAuditLogs allows all authenticated roles while canDeleteAuditLogs restricts deletion to Super Admin', () => {
  assert.equal(canViewAuditLogs('Super Admin'), true);
  assert.equal(canViewAuditLogs('Admin'), true);
  assert.equal(canViewAuditLogs('Sale'), true);
  assert.equal(canViewAuditLogs(undefined), false);
  assert.equal(canViewAuditLogs(''), false);

  assert.equal(canDeleteAuditLogs('Super Admin'), true);
  assert.equal(canDeleteAuditLogs('Admin'), false);
  assert.equal(canDeleteAuditLogs('Sale'), false);
  assert.equal(canDeleteAuditLogs(undefined), false);
});

test('buildProductPriceAuditEntry captures previous & new price/discount values and skips non-price edits', () => {
  const unchanged = buildProductPriceAuditEntry({
    before: baseProduct,
    after: { ...baseProduct, note: 'แก้หมายเหตุเท่านั้น' },
    actor: { username: 'staff1', name: 'พนักงานขาย 1', role: 'Admin' },
  });
  assert.equal(unchanged, null);

  const edited = buildProductPriceAuditEntry({
    before: baseProduct,
    after: { ...baseProduct, price: 125, discount: '5%' },
    actor: { username: 'staff1', name: 'พนักงานขาย 1', role: 'Admin' },
    createdAt: '2026-05-01T10:00:00.000Z',
  });
  assert.ok(edited);
  assert.equal(edited.category, 'product_price');
  assert.equal(edited.actorUsername, 'staff1');
  assert.equal(edited.actorName, 'พนักงานขาย 1');
  assert.equal(edited.before?.price, 100);
  assert.equal(edited.after?.price, 125);
  assert.equal(edited.before?.discount, '10%');
  assert.equal(edited.after?.discount, '5%');
});

test('buildPaymentTermAuditEntry and buildCustomerPaymentTermAuditEntry normalize and detect changes', () => {
  const same = buildPaymentTermAuditEntry({
    targetType: 'quotation',
    targetId: 'QT6901001',
    targetLabel: 'QT6901001 · ร้าน ก',
    beforeTerm: '30',
    afterTerm: '30',
    actor: { username: 'user1', name: 'ผู้ใช้ 1', role: 'Sale' },
  });
  assert.equal(same, null);

  const changed = buildPaymentTermAuditEntry({
    targetType: 'quotation',
    targetId: 'QT6901001',
    targetLabel: 'QT6901001 · ร้าน ก',
    beforeTerm: '30',
    afterTerm: 'เงินสด',
    customerName: 'ร้าน ก',
    actor: { username: 'user1', name: 'ผู้ใช้ 1', role: 'Sale' },
  });
  assert.ok(changed);
  assert.equal(changed.category, 'payment_term');
  assert.equal(changed.before?.paymentTerm, '30');
  assert.equal(changed.after?.paymentTerm, 'เงินสด');

  const custBefore: Customer = {
    id: 'c1',
    code: 'CUST-001',
    name: 'ร้าน ก',
    address: '',
    taxId: '',
    phone: '',
    shipping: '',
    paymentTerm: '30',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  const custChanged = buildCustomerPaymentTermAuditEntry({
    beforeCustomer: custBefore,
    afterCustomer: { ...custBefore, paymentTerm: '60' },
    quoteNumber: 'QT6901002',
    actor: { username: 'staff1', name: 'พนักงานขาย 1', role: 'Admin' },
  });
  assert.ok(custChanged);
  assert.equal(custChanged.targetType, 'customer');
  assert.equal(custChanged.before?.paymentTerm, '30');
  assert.equal(custChanged.after?.paymentTerm, '60');
});

test('buildQuotationDeleteAuditEntry and buildBackorderDeleteAuditEntry store compact before snapshot and itemsPreview', () => {
  const quote: QuotationRecord = {
    quoteNumber: 'QT6901009',
    date: '09/01/2569',
    customerId: 'CUST-001',
    customerName: 'ร้าน ก',
    customerAddress: 'กทม.',
    customerTaxId: '0105551234567',
    customerContact: '02-111-2222',
    customerShipping: 'ขนส่ง',
    validDays: '30',
    paymentTerm: '30',
    note: 'หมายเหตุ',
    includeVat: true,
    grandTotal: 1070,
    updatedBy: 'staff1',
    updatedAt: '2026-01-09T00:00:00.000Z',
    items: [
      {
        id: 'qi-1',
        productId: 'p1',
        code: '01-01-1001',
        name: 'กลอนเหล็ก',
        pkg: '1 : 20',
        unit: 'โหล',
        basePrice: 100,
        customPrice: 100,
        qty: 10,
        customDiscount: '0%',
        itemDiscVal: 0,
        statusMode: 'normal',
        includeCash: false,
        cashPercent: '3%',
        note: '-',
      },
    ],
  };

  const qEntry = buildQuotationDeleteAuditEntry({
    quotation: quote,
    actor: { username: 'admin', name: 'ผู้ดูแลระบบ', role: 'Super Admin' },
  });
  assert.equal(qEntry.category, 'quotation_delete');
  assert.equal(qEntry.before?.grandTotal, 1070);
  assert.equal(qEntry.itemsPreview?.length, 1);
  assert.equal(qEntry.itemsPreview?.[0].lineTotal, 1000);

  const backorder: BackorderRecord = {
    id: 'BO-202601-001',
    date: '2026-01-10',
    poNumber: 'PO-99',
    customerId: 'CUST-001',
    customerName: 'ร้าน ก',
    customerAddress: 'กทม.',
    customerShipping: 'ขนส่ง',
    grandTotal: 500,
    note: 'ค้างส่ง',
    images: ['data:image/jpeg;base64,HUGE_IMAGE'],
    status: 'ค้างส่ง',
    updatedBy: 'staff1',
    updatedAt: '2026-01-10T00:00:00.000Z',
    items: [
      {
        ...quote.items[0],
        qty: 5,
        deliveryDate: '2026-01-20',
      },
    ],
  };

  const bEntry = buildBackorderDeleteAuditEntry({
    backorder,
    actor: { username: 'staff1', name: 'พนักงานขาย 1', role: 'Admin' },
  });
  assert.equal(bEntry.category, 'backorder_delete');
  assert.equal(bEntry.before?.poNumber, 'PO-99');
  assert.equal(bEntry.before?.imagesCount, 1);
  // Ensure base64 image data is never copied into audit log
  assert.equal(JSON.stringify(bEntry).includes('HUGE_IMAGE'), false);
});

test('filterAuditLogs and mergeAuditLogs filter by category/search and deduplicate newest-first', () => {
  const e1 = buildProductPriceAuditEntry({
    before: baseProduct,
    after: { ...baseProduct, price: 110 },
    actor: { username: 'staff1', name: 'สมชาย', role: 'Admin' },
    createdAt: '2026-05-01T08:00:00.000Z',
  })!;
  const e2 = buildPaymentTermAuditEntry({
    targetType: 'quotation',
    targetId: 'QT6905001',
    targetLabel: 'QT6905001 · ร้าน ข',
    beforeTerm: '30',
    afterTerm: 'เงินสด',
    actor: { username: 'user1', name: 'วิภา', role: 'Sale' },
    createdAt: '2026-05-01T09:00:00.000Z',
  })!;

  const merged = mergeAuditLogs([e1], [e2, e1]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, e2.id);

  assert.equal(filterAuditLogs(merged, { category: 'product_price' }).length, 1);
  assert.equal(filterAuditLogs(merged, { category: 'all', query: 'วิภา' }).length, 1);
  assert.equal(filterAuditLogs(merged, { category: 'all', query: '01-01-1001' }).length, 1);
});

test('shouldShowAuditLogActor hides Super Admin entries only and excludes them from search haystack', () => {
  const superEntry = buildProductPriceAuditEntry({
    before: baseProduct,
    after: { ...baseProduct, price: 150 },
    actor: { username: 'Peck', name: 'เจ้าของระบบ', role: 'Super Admin' },
  })!;
  const adminEntry = buildProductPriceAuditEntry({
    before: baseProduct,
    after: { ...baseProduct, price: 160 },
    actor: { username: 'staff1', name: 'สมชาย', role: 'Admin' },
  })!;
  const saleEntry = buildPaymentTermAuditEntry({
    targetType: 'quotation',
    targetId: 'QT6905009',
    targetLabel: 'QT6905009 · ร้าน ค',
    beforeTerm: '30',
    afterTerm: '60',
    actor: { username: 'sale1', name: 'นภา', role: 'Sale' },
  })!;

  assert.equal(shouldShowAuditLogActor(superEntry), false);
  assert.equal(shouldShowAuditLogActor(adminEntry), true);
  assert.equal(shouldShowAuditLogActor(saleEntry), true);

  const list = [superEntry, adminEntry, saleEntry];
  assert.equal(filterAuditLogs(list, { query: 'Peck' }).length, 0);
  assert.equal(filterAuditLogs(list, { query: 'เจ้าของระบบ' }).length, 0);
  assert.equal(filterAuditLogs(list, { query: 'Super Admin' }).length, 0);
  // Still searchable by product code and summary
  assert.equal(filterAuditLogs(list, { query: '150' }).length, 1);
  // Admin and Sale actors remain searchable
  assert.equal(filterAuditLogs(list, { query: 'สมชาย' }).length, 1);
  assert.equal(filterAuditLogs(list, { query: 'นภา' }).length, 1);
});

test('buildProductPriceAuditEntriesFromSheetDiff detects price, discount, and cashPercent edits with normalization', () => {
  const beforeProducts: Product[] = [
    baseProduct,
    { ...baseProduct, id: 'p2', code: '01-01-1002', name: 'บานพับ 4"', price: 200, discount: '5%', cashPercent: '3%' },
    { ...baseProduct, id: 'p3', code: '01-01-1003', name: 'กุญแจลูกบิด', price: 300, discount: '10%', cashPercent: '3%' },
    { ...baseProduct, id: 'p4', code: '01-01-1004', name: 'ตะปูเกลียว', price: 50, discount: 'net', cashPercent: '0%' },
  ];

  const afterProducts: Product[] = [
    // Price, discount, cashPercent all changed
    { ...beforeProducts[0], price: 120, discount: '15%', cashPercent: '2%' },
    // Only discount changed
    { ...beforeProducts[1], discount: '0.08' },
    // Normalized equivalent values -> should NOT create an audit entry
    { ...beforeProducts[2], discount: '0.1', cashPercent: '0.03' },
    // Only cashPercent changed
    { ...beforeProducts[3], cashPercent: '5%' },
    // Newly added product -> no before record, skip
    { ...baseProduct, id: 'p5', code: '01-01-9999', name: 'สินค้าใหม่', price: 999 },
  ];

  const entries = buildProductPriceAuditEntriesFromSheetDiff({
    beforeProducts,
    afterProducts,
    actor: { username: 'google-sheets', name: 'Google Sheets', role: 'Admin' },
    createdAt: '2026-06-01T12:00:00.000Z',
  });

  assert.equal(entries.length, 3);
  assert.equal(new Set(entries.map((e) => e.id)).size, 3);

  const e0 = entries[0];
  assert.equal(e0.category, 'product_price');
  assert.equal(e0.targetLabel, '[01-01-1001] กลอนเหล็ก CR 4"');
  assert.equal(e0.before?.price, 100);
  assert.equal(e0.after?.price, 120);
  assert.equal(e0.before?.discount, '10%');
  assert.equal(e0.after?.discount, '15%');
  assert.equal(e0.before?.cashPercent, '3%');
  assert.equal(e0.after?.cashPercent, '2%');
  assert.match(e0.summary, /ราคา 100\.00 → 120\.00 ฿/);
  assert.match(e0.summary, /ส่วนลด 10% → 15%/);
  assert.match(e0.summary, /เงินสด 3% → 2%/);

  const e1 = entries[1];
  assert.equal(e1.targetId, '01-01-1002');
  assert.equal(e1.before?.discount, '5%');
  assert.equal(e1.after?.discount, '8%');

  const e2 = entries[2];
  assert.equal(e2.targetId, '01-01-1004');
  assert.equal(e2.before?.cashPercent, '0%');
  assert.equal(e2.after?.cashPercent, '5%');
});

test('mergeAuditLogs retains over 10,000 entries automatically without capping at 10 or 500', () => {
  assert.ok(MAX_AUDIT_LOG_ENTRIES > 10000);
  const total = 10500;
  const baseMs = Date.parse('2026-01-01T00:00:00.000Z');
  const existing = Array.from({ length: total }, (_, idx) =>
    buildProductPriceAuditEntry({
      before: { ...baseProduct, price: 100 },
      after: { ...baseProduct, price: 101 + (idx % 50) },
      actor: { username: 'google-sheets', name: 'Google Sheets', role: 'Admin' },
      createdAt: new Date(baseMs + idx * 1000).toISOString(),
      idSuffix: `bulk-${idx}`,
    })!
  );
  const merged = mergeAuditLogs(existing, []);
  assert.equal(merged.length, total);
  assert.equal(merged[0].createdAt, new Date(baseMs + (total - 1) * 1000).toISOString());
  assert.equal(merged[total - 1].createdAt, new Date(baseMs).toISOString());
});


