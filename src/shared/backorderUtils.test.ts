import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canAccessBackorders,
  canViewBackorderRecords,
  compareDatesClosestToToday,
  flattenAndSortBackorderRows,
  formatBackorderDateDisplay,
  groupBackorderEntriesForDisplay,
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

test('canAccessBackorders allows only Super Admin and Admin; canViewBackorderRecords also allows Sale', () => {
  assert.equal(canAccessBackorders('Super Admin'), true);
  assert.equal(canAccessBackorders('Admin'), true);
  assert.equal(canAccessBackorders('Sale'), false);
  assert.equal(canAccessBackorders(undefined), false);

  assert.equal(canViewBackorderRecords('Super Admin'), true);
  assert.equal(canViewBackorderRecords('Admin'), true);
  assert.equal(canViewBackorderRecords('Sale'), true);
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

test('groupBackorderEntriesForDisplay combines same-date or same-PO rows into one group with one image', () => {
  const today = new Date(2026, 11, 16, 10, 0);
  const img1 = 'https://example.com/img-1.jpg';
  const img2 = 'https://example.com/img-2.jpg';
  const img3 = 'https://example.com/img-3.jpg';
  const imgOtherStore = 'https://example.com/img-other.jpg';

  const records: BackorderRecord[] = [
    // Store A, Dec 18, PO-1 (oldest image)
    makeRecord({
      id: 'BO-1',
      date: '2026-12-18',
      poNumber: 'PO-1',
      customerId: 'C100',
      customerName: 'ร้านเอ',
      updatedAt: '2026-12-16T08:00:00.000Z',
      images: [img1],
    }),
    // Store A, Dec 18 (SAME DATE), PO-2 (newer image) -> merges with BO-1
    makeRecord({
      id: 'BO-2',
      date: '2026-12-18',
      poNumber: 'PO-2',
      customerId: 'C100',
      customerName: 'ร้านเอ',
      updatedAt: '2026-12-16T10:00:00.000Z',
      images: [img2],
    }),
    // Store A, Dec 22 (different date), po-2 (SAME PO case-insensitive) -> transitive merge with BO-1 & BO-2
    makeRecord({
      id: 'BO-3',
      date: '2026-12-22',
      poNumber: 'po-2',
      customerId: 'C100',
      customerName: 'ร้านเอ',
      updatedAt: '2026-12-16T09:00:00.000Z',
      images: [],
    }),
    // Store A, Dec 28, PO-99 (different date & different PO) -> separate entry with img3
    makeRecord({
      id: 'BO-4',
      date: '2026-12-28',
      poNumber: 'PO-99',
      customerId: 'C100',
      customerName: 'ร้านเอ',
      updatedAt: '2026-12-16T09:30:00.000Z',
      images: [img3],
    }),
    // Store B, Dec 18 (same date, DIFFERENT STORE) -> MUST stay separate
    makeRecord({
      id: 'BO-5',
      date: '2026-12-18',
      poNumber: 'PO-B1',
      customerId: 'C200',
      customerName: 'ร้านบี',
      updatedAt: '2026-12-16T11:00:00.000Z',
      images: [imgOtherStore],
    }),
  ];

  // Add images property directly since makeRecord omits it
  records[0].images = [img1];
  records[1].images = [img2];
  records[2].images = [];
  records[3].images = [img3];
  records[4].images = [imgOtherStore];

  const grouped = groupBackorderEntriesForDisplay(records, today);
  assert.equal(grouped.length, 3);

  // Store A combined group (BO-1 + BO-2 + BO-3)
  const storeAMerged = grouped.find(
    (g) => g.customerId === 'C100' && g.records.length === 3
  );
  assert.ok(storeAMerged);
  assert.equal(storeAMerged.isCombined, true);
  assert.equal(storeAMerged.mergedReason, 'both');
  assert.equal(storeAMerged.totalItems, 3);
  assert.equal(storeAMerged.primaryImage, img2); // newest record with image wins
  assert.deepEqual(storeAMerged.allImages, [img2, img1]);
  assert.equal(storeAMerged.primaryRecord.id, 'BO-2');
  assert.equal(storeAMerged.dates.length, 2);
  assert.equal(storeAMerged.poNumbers.length, 2);

  // Store A separate entry (BO-4)
  const storeASingle = grouped.find(
    (g) => g.customerId === 'C100' && g.records.length === 1
  );
  assert.ok(storeASingle);
  assert.equal(storeASingle.isCombined, false);
  assert.equal(storeASingle.mergedReason, 'none');
  assert.equal(storeASingle.primaryImage, img3);

  // Store B separate entry (BO-5)
  const storeB = grouped.find((g) => g.customerId === 'C200');
  assert.ok(storeB);
  assert.equal(storeB.records.length, 1);
  assert.equal(storeB.primaryImage, imgOtherStore);
});

test('groupBackorderEntriesForDisplay merges same-PO items with different dates and keeps no-PO different-date items separate', () => {
  const today = new Date(2026, 11, 16, 10, 0);
  const imgA = 'https://example.com/a.jpg';
  const r1 = makeRecord({
    id: 'BO-PO-1',
    date: '2026-12-17',
    poNumber: 'PO-SHARED',
    customerId: 'C300',
    customerName: 'ร้านซี',
    updatedAt: '2026-12-16T08:00:00.000Z',
  });
  r1.images = [imgA];
  const r2 = makeRecord({
    id: 'BO-PO-2',
    date: '2026-12-25',
    poNumber: 'PO-SHARED',
    customerId: 'C300',
    customerName: 'ร้านซี',
    updatedAt: '2026-12-16T09:00:00.000Z',
  });
  r2.images = [];

  const groupedSamePo = groupBackorderEntriesForDisplay([r1, r2], today);
  assert.equal(groupedSamePo.length, 1);
  assert.equal(groupedSamePo[0].mergedReason, 'po');
  assert.equal(groupedSamePo[0].primaryImage, imgA);
  assert.equal(groupedSamePo[0].totalItems, 2);

  // Different dates with empty PO should stay separate
  const r3 = makeRecord({
    id: 'BO-NP-1',
    date: '2026-12-17',
    poNumber: '-',
    customerId: 'C400',
    customerName: 'ร้านดี',
  });
  r3.poNumber = '';
  const r4 = makeRecord({
    id: 'BO-NP-2',
    date: '2026-12-25',
    poNumber: '-',
    customerId: 'C400',
    customerName: 'ร้านดี',
  });
  r4.poNumber = '';

  const groupedNoPo = groupBackorderEntriesForDisplay([r3, r4], today);
  assert.equal(groupedNoPo.length, 2);
});

