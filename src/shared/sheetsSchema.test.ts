import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKORDER_IMAGE_SHEET_HEADERS,
  SHEETS_IMAGE_CHUNK_SIZE,
  backorderImagesToRows,
  backordersToRows,
  customersToRows,
  mergeBackorderImageRowsIntoRecords,
  quotationsToRows,
  rowsToBackorders,
  rowsToCustomers,
  rowsToQuotations,
  rowsToUsers,
  usersToRows,
} from './sheetsSchema';
import type { BackorderRecord, Customer, QuotationRecord, UserAccount } from './types';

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
      'เบอร์โทรผู้ดูแล',
      'สาขา',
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
      '081-234-5678',
      'สาขาพระราม 2',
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
  assert.equal(parsed[0].salesPhone, '081-234-5678');
  assert.equal(parsed[0].customerBranch, 'สาขาพระราม 2');
  assert.equal(parsed[0].note, 'ส่งด่วนภายในวัน');
  assert.equal(parsed[0].items.length, 1);
  assert.equal(parsed[0].grandTotal, 192.6);
});

test('quotationsToRows and customersToRows round-trip with exact Google Sheet column headers', () => {
  const customer: Customer = {
    id: 'c-1',
    code: 'CUST-010',
    name: 'ร้านตัวอย่าง',
    branch: 'สำนักงานใหญ่',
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
    branch: 'สาขาบางนา',
    paymentTerm: 'โอนก่อนส่ง',
    ownerUsername: 'sale1',
  };
  const cRows = customersToRows([customer, customCustomer]);
  assert.ok(cRows[0].includes('สาขา'));
  assert.ok(cRows[0].includes('เจ้าของข้อมูล (Username)'));
  const cParsed = rowsToCustomers(cRows, []);
  assert.equal(cParsed[0].paymentTerm, 'เงินสด');
  assert.equal(cParsed[0].taxId, '0103534038184');
  assert.equal(cParsed[0].branch, 'สำนักงานใหญ่');
  assert.equal(cParsed[0].ownerUsername, undefined);
  assert.equal(cParsed[1].paymentTerm, 'โอนก่อนส่ง');
  assert.equal(cParsed[1].branch, 'สาขาบางนา');
  assert.equal(cParsed[1].ownerUsername, 'sale1');

  const quote: QuotationRecord = {
    quoteNumber: 'QT6912010',
    date: '14 ธ.ค. 2569',
    customerId: 'CUST-010',
    customerName: 'ร้านตัวอย่าง',
    customerBranch: 'สำนักงานใหญ่',
    customerAddress: '12/3 กทม.',
    customerTaxId: '0103534038184',
    customerContact: '081-222-3333',
    customerShipping: 'รถบริษัท',
    validDays: '90',
    paymentTerm: 'เงินสด',
    salesContact: 'ผู้ใช้งานทั่วไป',
    salesPhone: '089-111-2222',
    note: 'ทดสอบหมายเหตุ',
    internalNote: 'ลดพิเศษลูกค้าประจำ · นัดส่งวันศุกร์',
    includeVat: true,
    grandTotal: 535,
    items: [],
    ownerUsername: 'sale1',
    createdBy: 'sale1',
    updatedAt: '2026-12-14T00:00:00.000Z',
  };
  const qRows = quotationsToRows([quote]).map((r) => r.map(String));
  assert.ok(qRows[0].includes('ผู้ดูแล'));
  assert.ok(qRows[0].includes('เบอร์โทรผู้ดูแล'));
  assert.ok(qRows[0].includes('สาขา'));
  assert.ok(qRows[0].includes('หมายเหตุภายใน'));
  assert.ok(qRows[0].includes('เจ้าของข้อมูล (Username)'));
  assert.ok(qRows[0].includes('ผู้สร้าง (Username)'));
  const qParsed = rowsToQuotations(qRows);
  assert.equal(qParsed[0].validDays, '90');
  assert.equal(qParsed[0].paymentTerm, 'เงินสด');
  assert.equal(qParsed[0].customerBranch, 'สำนักงานใหญ่');
  assert.equal(qParsed[0].salesContact, 'ผู้ใช้งานทั่วไป');
  assert.equal(qParsed[0].salesPhone, '089-111-2222');
  assert.equal(qParsed[0].customerTaxId, '0103534038184');
  assert.equal(qParsed[0].includeVat, true);
  assert.equal(qParsed[0].note, 'ทดสอบหมายเหตุ');
  assert.equal(qParsed[0].internalNote, 'ลดพิเศษลูกค้าประจำ · นัดส่งวันศุกร์');
  assert.equal(qParsed[0].ownerUsername, 'sale1');
  assert.equal(qParsed[0].createdBy, 'sale1');

  // Column present with blank cell -> explicit empty string so clears propagate
  const blankNoteRows = quotationsToRows([{ ...quote, internalNote: '' }]).map((r) => r.map(String));
  const blankNoteParsed = rowsToQuotations(blankNoteRows);
  assert.equal(Object.prototype.hasOwnProperty.call(blankNoteParsed[0], 'internalNote'), true);
  assert.equal(blankNoteParsed[0].internalNote, '');

  // Legacy sheet missing 'หมายเหตุภายใน' / owner / creator headers -> omit properties cleanly
  const legacyHeaders = qRows[0].slice(0, -3);
  const legacyData = qRows[1].slice(0, -3);
  const legacyParsed = rowsToQuotations([legacyHeaders, legacyData]);
  assert.equal(Object.prototype.hasOwnProperty.call(legacyParsed[0], 'internalNote'), false);
  assert.equal(legacyParsed[0].ownerUsername, undefined);
  assert.equal(legacyParsed[0].createdBy, undefined);
});

test('usersToRows and rowsToUsers round-trip with เบอร์โทร column and stay backward-compatible', () => {
  const users: UserAccount[] = [
    {
      id: 'u-1',
      username: 'staff1',
      password: '123',
      role: 'Admin',
      name: 'พนักงานขาย 1',
      phone: '081-999-8888',
      status: 'Active',
    },
  ];
  const rows = usersToRows(users);
  assert.deepEqual(rows[0], ['Username', 'Password', 'Role', 'Name', 'Status', 'เบอร์โทร']);
  const parsed = rowsToUsers(rows);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].phone, '081-999-8888');

  // Legacy 5-column sheet without เบอร์โทร still parses cleanly
  const legacyParsed = rowsToUsers([
    ['Username', 'Password', 'Role', 'Name', 'Status'],
    ['user1', '123', 'Users', 'สมหญิง', 'Active'],
  ]);
  assert.equal(legacyParsed.length, 1);
  assert.equal(legacyParsed[0].name, 'สมหญิง');
  assert.equal(legacyParsed[0].phone, '');
});

test('backordersToRows and rowsToBackorders round-trip with per-item delivery dates', () => {
  const rec: BackorderRecord = {
    id: 'BO691216-ABCD',
    date: '2026-12-20',
    poNumber: 'PO-9988',
    customerId: 'CUST-010',
    customerName: 'ร้านตัวอย่าง',
    customerBranch: 'สาขาลาดพร้าว',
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
  assert.ok(rows[0].includes('สาขา'));
  const parsed = rowsToBackorders(rows);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].id, 'BO691216-ABCD');
  assert.equal(parsed[0].poNumber, 'PO-9988');
  assert.equal(parsed[0].customerBranch, 'สาขาลาดพร้าว');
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

test('backorderImagesToRows and mergeBackorderImageRowsIntoRecords round-trip oversized images safely under 50k cell limit', () => {
  const bigBase64Payload = 'A'.repeat(105_000);
  const img1 = `data:image/jpeg;base64,${bigBase64Payload}`;
  const img2 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';

  const records = [
    {
      id: 'BO-IMG-1',
      date: '2026-12-20',
      poNumber: 'PO-1',
      customerId: 'C1',
      customerName: 'ร้านทดสอบ',
      customerAddress: '',
      customerShipping: 'SSK',
      grandTotal: 100,
      items: [],
      note: '',
      images: [img1, img2],
      status: 'ค้างส่ง',
      updatedAt: '2026-12-20T00:00:00.000Z',
    },
    {
      id: 'BO-IMG-2',
      date: '2026-12-20',
      poNumber: 'PO-2',
      customerId: 'C2',
      customerName: 'ร้านไม่มีรูป',
      customerAddress: '',
      customerShipping: 'SSK',
      grandTotal: 200,
      items: [],
      note: '',
      status: 'ค้างส่ง',
      updatedAt: '2026-12-20T00:00:00.000Z',
    },
  ];

  const rows = backorderImagesToRows(records);
  assert.deepEqual(rows[0], [...BACKORDER_IMAGE_SHEET_HEADERS]);
  assert.equal(rows.length, 1 + 3 + 1); // 3 chunks for img1 (>90k chars) + 1 chunk for img2
  for (let i = 1; i < rows.length; i++) {
    assert.ok(
      rows[i][3].length <= SHEETS_IMAGE_CHUNK_SIZE && rows[i][3].length < 50_000,
      `Chunk row ${i} exceeds Sheets cell limit`
    );
  }

  // Shuffle data rows to ensure out-of-order reassembly works accurately
  const shuffled = [rows[0], rows[4], rows[3], rows[1], rows[2]];
  const withoutImages = records.map(({ images: _ignored, ...rest }) => rest);
  const merged = mergeBackorderImageRowsIntoRecords(withoutImages, shuffled);

  assert.equal(merged[0].images?.length, 2);
  assert.equal(merged[0].images?.[0], img1);
  assert.equal(merged[0].images?.[1], img2);
  assert.equal(merged[1].images, undefined);
});


