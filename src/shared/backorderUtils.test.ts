import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canAccessBackorders,
  canViewBackorderRecords,
  compareDatesClosestToToday,
  flattenAndSortBackorderRows,
  formatBackorderDateDisplay,
  groupBackordersByCustomer,
  pickVisibleCustomerFieldsForBackorder,
} from './backorderUtils.ts';
import type { BackorderRecord, Customer } from './types.ts';

function makeRecord(overrides: Partial<BackorderRecord>): BackorderRecord {
  return {
    id: overrides.id || 'BO-1',
    date: overrides.date || '2026-12-16',
    poNumber: overrides.poNumber || 'PO-001',
    customerId: overrides.customerId ?? 'C001',
    customerName: overrides.customerName || 'ร้าน ก่อสร้างไทย',
    customerAddress: overrides.customerAddress || 'กทม.',
    customerShipping: overrides.customerShipping || 'รถบริษัท',
    grandTotal: overrides.grandTotal ?? 1000,
    items: overrides.items || [
      {
        id: 'item-1',
        productId: 'p-1',
        code: 'P001',
        name: 'น็อตสกรู',
        pkg: 'กล่อง',
        unit: 'กล่อง',
        basePrice: 100,
        customPrice: 100,
        qty: 10,
        customDiscount: '0%',
        itemDiscVal: 0,
        statusMode: 'normal',
        includeCash: false,
        cashPercent: '0%',
        note: '-',
        deliveryDate: overrides.date || '2026-12-16',
      },
    ],
    note: overrides.note || '',
    status: overrides.status || 'ค้างส่ง',
    updatedBy: overrides.updatedBy || 'admin',
    updatedAt: overrides.updatedAt || '2026-12-16T01:00:00.000Z',
  };
}

test('canAccessBackorders allows only Super Admin and Admin; canViewBackorderRecords also allows Users', () => {
  assert.equal(canAccessBackorders('Super Admin'), true);
  assert.equal(canAccessBackorders('Admin'), true);
  assert.equal(canAccessBackorders('Users'), false);
  assert.equal(canAccessBackorders(undefined), false);

  assert.equal(canViewBackorderRecords('Super Admin'), true);
  assert.equal(canViewBackorderRecords('Admin'), true);
  assert.equal(canViewBackorderRecords('Users'), true);
  assert.equal(canViewBackorderRecords(undefined), false);
});

test('pickVisibleCustomerFieldsForBackorder extracts only the 4 displayed fields', () => {
  const customer: Customer = {
    id: 'cust-1',
    code: 'C-88',
    name: 'ร้านเจริญรุ่ง',
    address: '99 ถ.สุขุมวิท',
    taxId: '1234567890123',
    phone: '0812345678',
    shipping: 'เคอรี่',
    paymentTerm: '30',
    updatedAt: '2026-12-16T00:00:00.000Z',
  };
  const picked = pickVisibleCustomerFieldsForBackorder(customer);
  assert.deepEqual(picked, {
    customerId: 'C-88',
    customerName: 'ร้านเจริญรุ่ง',
    customerAddress: '99 ถ.สุขุมวิท',
    customerShipping: 'เคอรี่',
  });
  assert.equal('taxId' in picked, false);
  assert.equal('phone' in picked, false);
  assert.equal('paymentTerm' in picked, false);
});

test('compareDatesClosestToToday sorts closest date to real today first', () => {
  const today = new Date(2026, 11, 16, 14, 30); // Dec 16, 2026 local
  const dates = [
    '2026-12-25', // +9 days
    '2026-12-10', // -6 days
    '2026-12-16', // 0 days (today)
    '2026-12-15', // -1 day
    '2026-12-17', // +1 day (tie-breaks ahead of -1 day)
    '2026-12-19', // +3 days
    '',           // missing always last
  ];
  const sorted = [...dates].sort((a, b) => compareDatesClosestToToday(a, b, today));
  assert.deepEqual(sorted, [
    '2026-12-16',
    '2026-12-17',
    '2026-12-15',
    '2026-12-19',
    '2026-12-10',
    '2026-12-25',
    '',
  ]);
});

test('flattenAndSortBackorderRows sorts multi-date items of same customer closest to today first', () => {
  const today = new Date(2026, 11, 16, 9, 0);
  const rec = makeRecord({
    id: 'BO-MULTI',
    date: '2026-12-22',
    customerId: 'C001',
    customerName: 'ร้าน ส.พานิช',
    items: [
      {
        id: 'i-far',
        productId: 'p1',
        code: 'A1',
        name: 'สินค้าไกล',
        pkg: '-',
        unit: 'ชิ้น',
        basePrice: 50,
        customPrice: 50,
        qty: 2,
        customDiscount: '0%',
        itemDiscVal: 0,
        statusMode: 'normal',
        includeCash: false,
        cashPercent: '0%',
        note: '-',
        deliveryDate: '2026-12-28',
      },
      {
        id: 'i-near',
        productId: 'p2',
        code: 'A2',
        name: 'สินค้าใกล้สุด',
        pkg: '-',
        unit: 'ชิ้น',
        basePrice: 120,
        customPrice: 120,
        qty: 3,
        customDiscount: '0%',
        itemDiscVal: 0,
        statusMode: 'normal',
        includeCash: false,
        cashPercent: '0%',
        note: '-',
        deliveryDate: '2026-12-17',
      },
    ],
  });

  const rows = flattenAndSortBackorderRows([rec], today);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].item.name, 'สินค้าใกล้สุด');
  assert.equal(rows[0].date, '2026-12-17');
  assert.equal(rows[1].item.name, 'สินค้าไกล');
  assert.equal(rows[1].date, '2026-12-28');
});

test('groupBackordersByCustomer combines multiple dates for 1 store and orders stores by closest date', () => {
  const today = new Date(2026, 11, 16, 10, 0);
  const records: BackorderRecord[] = [
    makeRecord({
      id: 'BO-A1',
      date: '2026-12-24',
      poNumber: 'PO-A1',
      customerId: 'C100',
      customerName: 'ร้านเอ',
      customerShipping: 'ขนส่งเดิม',
      updatedAt: '2026-12-15T10:00:00.000Z',
    }),
    makeRecord({
      id: 'BO-A2',
      date: '2026-12-18',
      poNumber: 'PO-A2',
      customerId: 'C100',
      customerName: 'ร้านเอ',
      customerShipping: 'ขนส่งด่วนใหม่',
      updatedAt: '2026-12-16T10:00:00.000Z',
    }),
    makeRecord({
      id: 'BO-B1',
      date: '2026-12-16',
      poNumber: 'PO-B1',
      customerId: 'C200',
      customerName: 'ร้านบี',
    }),
  ];

  const groups = groupBackordersByCustomer(records, today);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].customerName, 'ร้านบี'); // Dec 16 is closest (0 days)
  assert.equal(groups[1].customerName, 'ร้านเอ'); // Dec 18 (+2 days) vs Dec 24
  assert.equal(groups[1].recordCount, 2);
  assert.equal(groups[1].rows.length, 2);
  assert.equal(groups[1].rows[0].date, '2026-12-18');
  assert.equal(groups[1].rows[1].date, '2026-12-24');
  assert.equal(groups[1].customerShipping, 'ขนส่งด่วนใหม่');
});

test('formatBackorderDateDisplay formats strictly as DD/MM/YYYY with BE in TH and CE in EN', () => {
  assert.equal(formatBackorderDateDisplay('2026-12-05', 'th'), '05/12/2569');
  assert.equal(formatBackorderDateDisplay('2026-12-05', 'en'), '05/12/2026');
  assert.equal(formatBackorderDateDisplay('', 'th'), '-');
  assert.equal(formatBackorderDateDisplay('', 'en'), '-');
});
