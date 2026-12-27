import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isBlankCustomerField,
  resolveQuotationForDisplay,
  syncCustomerFieldsToQuotation,
} from './customerQuotationSync.ts';
import type { Customer, QuotationRecord } from './types.ts';

function makeCustomer(overrides: Partial<Customer> = {}): Customer {
  return {
    id: 'cust-1',
    code: '19-7670002',
    name: 'ประเสริฐ การค้า 2002 จำกัด',
    branch: 'ราไวย์',
    address: '28/3 หมู่ 2 ต.ราไวย์ จ.ภูเก็ต 83130',
    taxId: '0835560018646',
    phone: '081-111-2222',
    shipping: 'ภูเก็ตมิตรธรรม',
    paymentTerm: '30',
    ownerUsername: 'sale03',
    updatedAt: '2026-12-26T10:00:00.000Z',
    ...overrides,
  };
}

function makeQuotation(overrides: Partial<QuotationRecord> = {}): QuotationRecord {
  return {
    quoteNumber: 'QT6912021',
    date: '2026-12-26',
    customerId: '19-7670002',
    customerName: 'ประเสริฐการค้า',
    customerBranch: 'ราไวย์',
    customerAddress: '',
    customerTaxId: '-',
    customerContact: '',
    customerShipping: '',
    validDays: '30',
    paymentTerm: '90',
    note: '',
    salesContact: 'ธนัช',
    salesPhone: '081-368-3815',
    includeVat: true,
    items: [],
    grandTotal: 599.39,
    updatedAt: '2026-12-26T10:00:00.000Z',
    ownerUsername: 'sale03',
    ...overrides,
  };
}

test('isBlankCustomerField treats empty string, whitespace, nullish, and hyphen as blank', () => {
  assert.equal(isBlankCustomerField(''), true);
  assert.equal(isBlankCustomerField('   '), true);
  assert.equal(isBlankCustomerField('-'), true);
  assert.equal(isBlankCustomerField(' - '), true);
  assert.equal(isBlankCustomerField(undefined), true);
  assert.equal(isBlankCustomerField(null), true);
  assert.equal(isBlankCustomerField('081-111-2222'), false);
});

test('syncCustomerFieldsToQuotation mode=none leaves quotation untouched', () => {
  const before = makeCustomer({ phone: '' });
  const after = makeCustomer({ phone: '089-999-8888' });
  const q = makeQuotation();
  const res = syncCustomerFieldsToQuotation(q, before, after, 'none');
  assert.equal(res.changed, false);
  assert.deepEqual(res.changedFields, []);
  assert.equal(res.quotation, q);
});

test('syncCustomerFieldsToQuotation mode=fill_and_changed fills blanks and updates changed fields while preserving custom overrides', () => {
  const before = makeCustomer({
    name: 'ประเสริฐ การค้า 2002 จำกัด',
    address: 'ที่อยู่เดิม',
    taxId: '',
    phone: '',
    shipping: '',
    paymentTerm: '30',
  });
  const after = makeCustomer({
    name: 'ประเสริฐ การค้า 2002 จำกัด (ใหม่)',
    address: 'ที่อยู่ใหม่',
    taxId: '0835560018646',
    phone: '081-234-5678',
    shipping: 'ขนส่งภูเก็ต',
    paymentTerm: '60',
  });
  const q = makeQuotation({
    customerName: 'ประเสริฐการค้า', // custom short name != before.name -> preserved
    customerAddress: 'ที่อยู่เดิม', // matches before.address -> updated
    customerTaxId: '-', // blank placeholder -> filled
    customerContact: '', // blank -> filled
    customerShipping: '', // blank -> filled
    paymentTerm: '90', // custom per-quote override != before.paymentTerm ('30') -> preserved
  });

  const res = syncCustomerFieldsToQuotation(q, before, after, 'fill_and_changed');
  assert.equal(res.changed, true);
  assert.deepEqual(
    [...res.changedFields].sort(),
    ['customerAddress', 'customerContact', 'customerShipping', 'customerTaxId']
  );
  assert.equal(res.quotation.customerName, 'ประเสริฐการค้า');
  assert.equal(res.quotation.customerAddress, 'ที่อยู่ใหม่');
  assert.equal(res.quotation.customerTaxId, '0835560018646');
  assert.equal(res.quotation.customerContact, '081-234-5678');
  assert.equal(res.quotation.customerShipping, 'ขนส่งภูเก็ต');
  assert.equal(res.quotation.paymentTerm, '90');
  // Original quotation is not mutated
  assert.equal(q.customerAddress, 'ที่อยู่เดิม');
});

test('syncCustomerFieldsToQuotation mode=fill_and_changed updates paymentTerm when quotation matched previous customer term', () => {
  const before = makeCustomer({ paymentTerm: '30' });
  const after = makeCustomer({ paymentTerm: '60' });
  const q = makeQuotation({ paymentTerm: '30' });

  const res = syncCustomerFieldsToQuotation(q, before, after, 'fill_and_changed');
  assert.equal(res.changed, true);
  assert.ok(res.changedFields.includes('paymentTerm'));
  assert.equal(res.quotation.paymentTerm, '60');
});

test('syncCustomerFieldsToQuotation mode=overwrite copies all customer fields and propagates intentional clears', () => {
  const before = makeCustomer({ branch: 'ราไวย์', paymentTerm: '30' });
  const after = makeCustomer({
    name: 'ประเสริฐ การค้า 2002 จำกัด',
    branch: '', // intentionally cleared
    address: '28/3 ราไวย์',
    taxId: '0835560018646',
    phone: '076-123-456',
    shipping: 'ภูเก็ตมิตรธรรม',
    paymentTerm: '60',
  });
  const q = makeQuotation({
    customerName: 'ประเสริฐการค้า',
    customerBranch: 'ราไวย์',
    customerAddress: 'ที่อยู่เก่า',
    customerTaxId: '0000000000000',
    customerContact: '000-000-0000',
    customerShipping: 'ขนส่งเก่า',
    paymentTerm: '90',
  });

  const res = syncCustomerFieldsToQuotation(q, before, after, 'overwrite');
  assert.equal(res.changed, true);
  assert.equal(res.quotation.customerName, 'ประเสริฐ การค้า 2002 จำกัด');
  assert.equal(res.quotation.customerBranch, '');
  assert.equal(res.quotation.customerAddress, '28/3 ราไวย์');
  assert.equal(res.quotation.customerTaxId, '0835560018646');
  assert.equal(res.quotation.customerContact, '076-123-456');
  assert.equal(res.quotation.customerShipping, 'ภูเก็ตมิตรธรรม');
  assert.equal(res.quotation.paymentTerm, '60');
});

test('resolveQuotationForDisplay fills blank or hyphen fields from live customer without mutating or overwriting saved values', () => {
  const cust = makeCustomer();
  const q = makeQuotation({
    customerName: 'ชื่อเดิมในใบ',
    customerAddress: '',
    customerTaxId: '-',
    customerContact: '',
    customerShipping: '',
    paymentTerm: '',
  });

  const resolved = resolveQuotationForDisplay(q, [cust]);
  assert.notEqual(resolved, q);
  assert.equal(resolved.customerName, 'ชื่อเดิมในใบ');
  assert.equal(resolved.customerAddress, cust.address);
  assert.equal(resolved.customerTaxId, cust.taxId);
  assert.equal(resolved.customerContact, cust.phone);
  assert.equal(resolved.customerShipping, cust.shipping);
  assert.equal(resolved.paymentTerm, '30');
  // Original untouched
  assert.equal(q.customerAddress, '');
  assert.equal(q.customerTaxId, '-');
});
