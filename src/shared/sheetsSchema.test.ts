import test from 'node:test';
import assert from 'node:assert/strict';
import {
  backordersToRows,
  customersToRows,
  quotationsToRows,
  rowsToBackorders,
  rowsToCustomers,
  rowsToQuotations,
} from './sheetsSchema';
import type { BackorderRecord, Customer, QuotationRecord } from './types';

test('rowsToQuotations maps reordered and aliased Google Sheets headers accurately', () => {
  const sampleItems = [
    {
      id: 'qi-1',
      productId: 'p-1',
      code: '01-01-1001',
      name: 'กลอนเหล็ก',
      pkg: '1 : 20',
      unit: 'โหล',
      basePrice: 100,
      customPrice: 100,
      qty: 2,
      customDiscount: '10%',
      itemDiscVal: 0,
      statusMode: 'normal',
      includeCash: false,
      cashPercent: '3%',
      note: '-',
    },
  ];

  // Columns intentionally reordered & using UI/Sheets alias headers
  const sheetRows = [
    [
      'หมายเหตุใบเสนอราคา',
      'วันที่เอกสาร',
      'เลขที่เอกสาร',
      'เรียน / ชื่อลูกค้า',
      'รหัสลูกค้า',
      'ที่อยู่ลูกค้า',
      'เบอร์ติดต่อ',
      'วิธีจัดส่ง',
      'เลขประจำตัวผู้เสียภาษีลูกค้า',
      'คิดภาษี',
      'วันยืนราคา',
      'เงื่อนไขการชำระ',
      'รายการสินค้า(JSON)',
      'ยอดสุทธิ',
      'ผู้ติดต่อ',
    ],
    [
      'ส่งด่วนภายในวัน',
      '14 ธ.ค. 2569',
      'QT6912008',
      'บจก. สหโลหะ',
      'CUST-008',
      '99 ถ.สาธุประดิษฐ์ กทม.',
      '02-888-9999',
      'ขนส่งเอกชน',
      '0105559998887',
      'มี',
      '45 วัน',
      '90 วัน',
      JSON.stringify(sampleItems),
      '', // Blank grandTotal should fallback-compute accurately (180 * 1.07 = 192.6)
      'สมชาย ฝ่ายขาย',
    ],
  ];

  const parsed = rowsToQuotations(sheetRows, '2026-12-14T00:00:00.000Z');
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].quoteNumber, 'QT6912008');
  assert.equal(parsed[0].date, '14 ธ.ค. 2569');
  assert.equal(parsed[0].customerId, 'CUST-008');
  assert.equal(parsed[0].customerName, 'บจก. สหโลหะ');
  assert.equal(parsed[0].customerAddress, '99 ถ.สาธุประดิษฐ์ กทม.');
  assert.equal(parsed[0].customerContact, '02-888-9999');
  assert.equal(parsed[0].customerShipping, 'ขนส่งเอกชน');
  assert.equal(parsed[0].customerTaxId, '0105559998887');
  assert.equal(parsed[0].includeVat, true);
  assert.equal(parsed[0].validDays, '45');
  assert.equal(parsed[0].paymentTerm, '90');
  assert.equal(parsed[0].salesContact, 'สมชาย ฝ่ายขาย');
  assert.equal(parsed[0].note, 'ส่งด่วนภายในวัน');
  assert.equal(parsed[0].items.length, 1);
  assert.equal(parsed[0].grandTotal, 192.6);
});

test('quotationsToRows and customersToRows round-trip with exact Google Sheet column headers', () => {
  const customer: Customer = {
    id: 'c-1',
    code: 'CUST-010',
    name: 'ร้านตัวอย่าง',
    address: '12/3 กทม.',
    taxId: '0103534038184',
    phone: '081-222-3333',
    shipping: 'รถบริษัท',
    paymentTerm: 'เงินสด',
    updatedAt: '2026-12-14T00:00:00.000Z',
  };
  const customCustomer: Customer = {
    ...customer,
    id: 'c-2',
    code: 'CUST-011',
    paymentTerm: 'โอนก่อนส่ง',
  };
  const cRows = customersToRows([customer, customCustomer]);
  const cParsed = rowsToCustomers(cRows, []);
  assert.equal(cParsed[0].paymentTerm, 'เงินสด');
  assert.equal(cParsed[0].taxId, '0103534038184');
  assert.equal(cParsed[1].paymentTerm, 'โอนก่อนส่ง');

  const quote: QuotationRecord = {
    quoteNumber: 'QT6912010',
    date: '14 ธ.ค. 2569',
    customerId: 'CUST-010',
    customerName: 'ร้านตัวอย่าง',
    customerAddress: '12/3 กทม.',
    customerTaxId: '0103534038184',
    customerContact: '081-222-3333',
    customerShipping: 'รถบริษัท',
    validDays: '90',
    paymentTerm: 'เงินสด',
    salesContact: 'ผู้ใช้งานทั่วไป',
    note: 'ทดสอบหมายเหตุ',
    includeVat: true,
    grandTotal: 535,
    items: [],
    updatedAt: '2026-12-14T00:00:00.000Z',
  };
  const qRows = quotationsToRows([quote]).map((r) => r.map(String));
  const qParsed = rowsToQuotations(qRows);
  assert.equal(qParsed[0].validDays, '90');
  assert.equal(qParsed[0].paymentTerm, 'เงินสด');
  assert.equal(qParsed[0].salesContact, 'ผู้ใช้งานทั่วไป');
  assert.equal(qParsed[0].customerTaxId, '0103534038184');
  assert.equal(qParsed[0].includeVat, true);
  assert.equal(qParsed[0].note, 'ทดสอบหมายเหตุ');
});

test('backordersToRows and rowsToBackorders round-trip with per-item delivery dates', () => {
  const rec: BackorderRecord = {
    id: 'BO691216-ABCD',
    date: '2026-12-20',
    poNumber: 'PO-9988',
    customerId: 'CUST-010',
    customerName: 'ร้านตัวอย่าง',
    customerAddress: '12/3 กทม.',
    customerShipping: 'ขนส่งเอกชน',
    grandTotal: 500,
    items: [
      {
        id: 'bi-1',
        productId: 'p1',
        code: 'A-100',
        name: 'สกรู',
        pkg: 'กล่อง',
        unit: 'กล่อง',
        basePrice: 250,
        customPrice: 250,
        qty: 2,
        customDiscount: '0%',
        itemDiscVal: 0,
        statusMode: 'normal',
        includeCash: false,
        cashPercent: '0%',
        note: '-',
        deliveryDate: '2026-12-18',
      },
    ],
    note: 'ส่งรอบเช้า',
    status: 'ค้างส่ง',
    updatedBy: 'admin',
    updatedAt: '2026-12-16T01:00:00.000Z',
  };

  const rows = backordersToRows([rec]).map((r) => r.map(String));
  const parsed = rowsToBackorders(rows);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].id, 'BO691216-ABCD');
  assert.equal(parsed[0].poNumber, 'PO-9988');
  assert.equal(parsed[0].customerShipping, 'ขนส่งเอกชน');
  assert.equal(parsed[0].items.length, 1);
  assert.equal(parsed[0].items[0].deliveryDate, '2026-12-18');
  assert.equal(parsed[0].grandTotal, 500);
});

test('rowsToBackorders maps user custom Google Sheet headers with รายการ column and handles plain text', () => {
  const customHeader = [
    'รหัสลูกค้า',
    'ชื่อลูกค้า',
    'ที่อยู่',
    'การขนส่ง',
    'วันที่',
    'เลขที่ PO',
    'รายการ',
  ];
  const dataRowJson = [
    '15-0210024',
    'ทู แมน อินเตอร์เทรด จำกัด',
    '123 ถนนสุขุมวิท',
    'SSK',
    '2026-12-16',
    'PO-202612',
    JSON.stringify([
      {
        id: 'bi-1',
        productId: '35-0014',
        code: '35-0014',
        name: 'ระดับน้ำแม่เหล็ก Pumpkin 24B-24"',
        pkg: '-',
        unit: 'อัน',
        basePrice: 203.5,
        customPrice: 203.5,
        qty: 12,
        customDiscount: '0%',
        itemDiscVal: 0,
        statusMode: 'normal',
        includeCash: false,
        cashPercent: '3%',
        note: '-',
        deliveryDate: '2026-12-16',
      },
    ]),
  ];
  const dataRowPlainText = [
    '15-0210006',
    'เคทีซี วัน อินเตอร์เทรด จำกัด',
    'บางบัวทอง',
    'SSK',
    '2026-12-15',
    'PO-991',
    '17-01-0098 น้ำยาล้างท่อตัน ตราLion (ไลอ้อน) · 3 โหล',
  ];

  const parsed = rowsToBackorders([customHeader, dataRowJson, dataRowPlainText]);
  assert.equal(parsed.length, 2);

  // Row 1 (JSON)
  assert.equal(parsed[0].customerId, '15-0210024');
  assert.equal(parsed[0].customerName, 'ทู แมน อินเตอร์เทรด จำกัด');
  assert.equal(parsed[0].customerShipping, 'SSK');
  assert.equal(parsed[0].poNumber, 'PO-202612');
  assert.equal(parsed[0].items.length, 1);
  assert.equal(parsed[0].items[0].name, 'ระดับน้ำแม่เหล็ก Pumpkin 24B-24"');
  assert.equal(parsed[0].items[0].qty, 12);

  // Row 2 (Plain text fallback)
  assert.equal(parsed[1].customerId, '15-0210006');
  assert.equal(parsed[1].customerName, 'เคทีซี วัน อินเตอร์เทรด จำกัด');
  assert.equal(parsed[1].items.length, 1);
  assert.equal(parsed[1].items[0].name, '17-01-0098 น้ำยาล้างท่อตัน ตราLion (ไลอ้อน) · 3 โหล');
});

