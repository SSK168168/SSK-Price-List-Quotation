import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseQuotationSequence,
  sortQuotationsForHistory,
} from './quotationSort.ts';
import type { QuotationRecord } from './types.ts';

function makeQuote(
  quoteNumber: string,
  overrides: Partial<QuotationRecord> & { _rowNum?: number } = {}
): QuotationRecord {
  return {
    quoteNumber,
    date: '12 ธ.ค. 2569',
    customerId: 'C001',
    customerName: 'ร้านทดสอบ',
    customerAddress: '-',
    customerTaxId: '-',
    customerContact: '-',
    customerShipping: '-',
    validDays: '30',
    paymentTerm: '30',
    note: '',
    includeVat: true,
    grandTotal: 1000,
    items: [],
    updatedAt: '2026-12-12T10:00:00.000Z',
    ...overrides,
  };
}

test('parseQuotationSequence parses standard QTYYMMNNN codes cleanly and ignores custom strings', () => {
  assert.deepEqual(parseQuotationSequence('QT6912001'), {
    year: 69,
    month: 12,
    seq: 1,
  });
  assert.deepEqual(parseQuotationSequence('qt70011005'), {
    year: 70,
    month: 1,
    seq: 1005,
  });
  assert.equal(parseQuotationSequence('QT-ROW-5'), null);
  assert.equal(parseQuotationSequence('INV-2026-01'), null);
});

test('sortQuotationsForHistory places most recently created QT numbers at the top regardless of Google Sheet append order', () => {
  const sheetAppendOrder = [
    makeQuote('QT6912001'),
    makeQuote('QT6912002'),
    makeQuote('QT6912010'),
    makeQuote('QT7001001'),
  ];

  const newest = sortQuotationsForHistory(sheetAppendOrder, 'newest');
  assert.deepEqual(
    newest.map((q) => q.quoteNumber),
    ['QT7001001', 'QT6912010', 'QT6912002', 'QT6912001']
  );

  // Original input array must never be mutated
  assert.deepEqual(
    sheetAppendOrder.map((q) => q.quoteNumber),
    ['QT6912001', 'QT6912002', 'QT6912010', 'QT7001001']
  );

  const oldest = sortQuotationsForHistory(sheetAppendOrder, 'oldest');
  assert.deepEqual(
    oldest.map((q) => q.quoteNumber),
    ['QT6912001', 'QT6912002', 'QT6912010', 'QT7001001']
  );
});

test('sortQuotationsForHistory keeps newly created quotation above an older quotation that was edited later', () => {
  const list = [
    makeQuote('QT6912001', { updatedAt: '2026-12-12T12:30:00.000Z' }),
    makeQuote('QT6912005', { updatedAt: '2026-12-12T09:00:00.000Z' }),
    makeQuote('QT6912003', { updatedAt: '2026-12-12T08:00:00.000Z' }),
  ];

  const sorted = sortQuotationsForHistory(list, 'newest');
  assert.deepEqual(
    sorted.map((q) => q.quoteNumber),
    ['QT6912005', 'QT6912003', 'QT6912001']
  );
});

test('sortQuotationsForHistory handles custom quote numbers using Thai/ISO date, updatedAt, and row hint', () => {
  const custom = [
    makeQuote('INV-A', {
      date: '10 ธ.ค. 2569',
      updatedAt: '2026-12-12T10:00:00.000Z',
    }),
    makeQuote('INV-B', {
      date: '12 ธ.ค. 2569',
      updatedAt: '2026-12-12T10:00:00.000Z',
    }),
    makeQuote('INV-C', {
      date: '12 ธ.ค. 2569',
      updatedAt: '2026-12-12T11:00:00.000Z',
    }),
  ];

  assert.deepEqual(
    sortQuotationsForHistory(custom, 'newest').map((q) => q.quoteNumber),
    ['INV-C', 'INV-B', 'INV-A']
  );
});
