import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBackorderDeleteAuditEntry,
  buildCustomerPaymentTermAuditEntry,
  buildPaymentTermAuditEntry,
  buildProductPriceAuditEntry,
  buildQuotationDeleteAuditEntry,
  canDeleteAuditLogs,
  canViewAuditLogs,
  filterAuditLogs,
  mergeAuditLogs,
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
