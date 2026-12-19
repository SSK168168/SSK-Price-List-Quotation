import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBackorderDraftFieldsFromSelection,
  buildQuotationDraftFieldsFromSelection,
  findCustomerPriceHistoryByCode,
} from './quotationHistoryHelpers';
import type { QuotationItem, QuotationRecord } from './types';

function makeItem(overrides: Partial<QuotationItem> = {}): QuotationItem {
  return {
    id: 'it-1',
    productId: 'p-1',
    code: '01-01-1001',
    name: 'กลอนเหล็ก',
    pkg: '1 : 20',
    unit: 'โหล',
    basePrice: 120,
    customPrice: 100,
    qty: 10,
    customDiscount: '10%',
    itemDiscVal: 5,
    statusMode: 'normal',
    includeCash: true,
    cashPercent: '3%',
    note: '-',
    ...overrides,
  };
}

function makeQuote(overrides: Partial<QuotationRecord> = {}): QuotationRecord {
  return {
    quoteNumber: 'QT6912008',
    date: '14 ธ.ค. 2569',
    customerId: 'CUST-001',
    customerName: 'ร้านตัวอย่าง การช่าง',
    customerAddress: '123 ถนนสุขุมวิท',
    customerTaxId: '0105551234567',
    customerContact: '02-111-2222',
    customerShipping: 'SSK',
    validDays: '30',
    paymentTerm: '30',
    note: 'ส่งรอบเช้า',
    includeVat: true,
    grandTotal: 1000,
    items: [makeItem()],
    updatedAt: '2026-12-14T00:00:00.000Z',
    ...overrides,
  };
}

test('findCustomerPriceHistoryByCode returns newest-first entries, excludes current quote, and caps at 5', () => {
  const quotes: QuotationRecord[] = [
    makeQuote({ quoteNumber: 'QT6912001', date: '1 ธ.ค. 2569', items: [makeItem({ customPrice: 90 })] }),
    makeQuote({ quoteNumber: 'QT6912002', date: '2 ธ.ค. 2569', items: [makeItem({ customPrice: 92 })] }),
    makeQuote({ quoteNumber: 'QT6912003', date: '3 ธ.ค. 2569', items: [makeItem({ customPrice: 94 })] }),
    makeQuote({ quoteNumber: 'QT6912004', date: '4 ธ.ค. 2569', items: [makeItem({ customPrice: 96 })] }),
    makeQuote({ quoteNumber: 'QT6912005', date: '5 ธ.ค. 2569', items: [makeItem({ customPrice: 98 })] }),
    makeQuote({ quoteNumber: 'QT6912006', date: '6 ธ.ค. 2569', items: [makeItem({ customPrice: 101 })] }),
    makeQuote({ quoteNumber: 'QT6912007', date: '7 ธ.ค. 2569', items: [makeItem({ customPrice: 105 })] }),
    // Unrelated customer
    makeQuote({
      quoteNumber: 'QT6912009',
      customerId: 'CUST-999',
      customerName: 'ร้านอื่น',
      items: [makeItem({ customPrice: 50 })],
    }),
  ];

  const historyMap = findCustomerPriceHistoryByCode(quotes, 'cust-001', '', {
    excludeQuoteNumber: 'QT6912007',
  });
  const entries = historyMap.get('01-01-1001');
  assert.ok(entries);
  assert.equal(entries.length, 5);
  assert.equal(entries[0].quoteNumber, 'QT6912006');
  assert.equal(entries[0].customPrice, 101);
  assert.equal(entries[4].quoteNumber, 'QT6912002');
  assert.equal(entries[0].customDiscount, '10%');
  assert.equal(entries[0].itemDiscVal, 5);
  assert.equal(entries[0].includeCash, true);
  assert.equal(entries[0].cashPercent, '3%');
});

test('buildQuotationDraftFieldsFromSelection copies only selected items with adjusted qty and fresh ids', () => {
  const original = makeQuote({
    items: [
      makeItem({ id: 'a', code: 'A-1', qty: 10 }),
      makeItem({ id: 'b', code: 'B-2', qty: 5 }),
    ],
    salesContact: 'พนักงานเดิม',
    salesPhone: '080-000-0000',
  });

  const draft = buildQuotationDraftFieldsFromSelection(
    original,
    [{ item: original.items[1], qty: 3 }],
    {
      quoteNumber: 'QT6912099',
      date: '19 ธ.ค. 2569',
      salesContact: 'แอดมินใหม่',
      salesPhone: '081-222-3333',
    }
  );

  assert.equal(draft.quoteNumber, 'QT6912099');
  assert.equal(draft.customerName, original.customerName);
  assert.equal(draft.salesContact, 'แอดมินใหม่');
  assert.equal(draft.salesPhone, '081-222-3333');
  assert.equal(draft.items.length, 1);
  assert.equal(draft.items[0].code, 'B-2');
  assert.equal(draft.items[0].qty, 3);
  assert.notEqual(draft.items[0].id, 'b');
  // Original record remains untouched
  assert.equal(original.items.length, 2);
  assert.equal(original.items[1].qty, 5);
});

test('buildBackorderDraftFieldsFromSelection sets PO, delivery date, and adjusted qty per selected item', () => {
  const original = makeQuote({
    items: [
      makeItem({ id: 'a', code: 'A-1', qty: 10 }),
      makeItem({ id: 'b', code: 'B-2', qty: 8 }),
    ],
  });

  const draft = buildBackorderDraftFieldsFromSelection(
    original,
    [{ item: original.items[0], qty: 4 }],
    { date: '2026-12-25', poNumber: 'PO-2026-11' }
  );

  assert.equal(draft.id, undefined);
  assert.equal(draft.poNumber, 'PO-2026-11');
  assert.equal(draft.date, '2026-12-25');
  assert.equal(draft.customerId, 'CUST-001');
  assert.equal(draft.customerShipping, 'SSK');
  assert.equal(draft.items.length, 1);
  assert.equal(draft.items[0].code, 'A-1');
  assert.equal(draft.items[0].qty, 4);
  assert.equal(draft.items[0].deliveryDate, '2026-12-25');
  assert.notEqual(draft.items[0].id, 'a');
});
