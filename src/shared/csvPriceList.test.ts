import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  parseCsvRows,
  parsePriceCell,
  parsePriceListCsv,
  productToRowCells,
} from './csvPriceList';
import {
  customersToRows,
  extractSpreadsheetId,
  productsToRows,
  quotationsToRows,
  resolveTabMapping,
  rowsToCustomers,
  rowsToProducts,
  rowsToQuotations,
  rowsToUsers,
  usersToRows,
} from './sheetsSchema';

test('parseCsvRows handles UTF-8 BOM, CRLF, quoted commas, and escaped quotes', () => {
  const sample =
    '\uFEFFรหัสสินค้า,ชื่อสินค้า,บรรจุ/ลัง,หน่วยนับ,ราคา,ส่วนลด,เงินสด,หมายเหตุ,ประเภทสินค้า\r\n' +
    '01-01-1001,"กลอนเหล็ก ชุบโครเมี่ยม CR 4""",1 : 60,โหล,"1,600.00",net,3%,ยกลังลด 5%,\r\n' +
    '14-03-0112,ถ่านไฟฟ้า,1,กล่อง,เช็คราคา,net,3%,,TOOLS\r\n';

  const rows = parseCsvRows(sample);
  assert.equal(rows.length, 3);
  const products = parsePriceListCsv(sample, '2026-01-01T00:00:00.000Z');
  assert.equal(products.length, 2);
  assert.equal(products[0].name, 'กลอนเหล็ก ชุบโครเมี่ยม CR 4"');
  assert.equal(products[0].price, 1600);
  assert.equal(products[0].category, 'HARDWARE');
  assert.equal(products[1].price, 0);
  assert.equal(products[1].note, 'ราคา: เช็คราคา');
  assert.equal(products[1].category, 'TOOLS');
});

test('parsePriceListCsv parses the entire attached Price_list_13e14706 CSV cleanly (11,777 items)', () => {
  const csvPath = path.resolve(process.cwd(), 'public/assets/aistudio/Price_list_13e14706');
  const raw = fs.readFileSync(csvPath, 'utf8');
  const products = parsePriceListCsv(raw, '2026-01-01T00:00:00.000Z');
  assert.equal(products.length, 11777);
  assert.equal(products[0].code, '01-01-1001');
  assert.equal(products[products.length - 1].code, '03-02-2900');
  assert.ok(products.every((p) => p.id && p.name && Number.isFinite(p.price)));

  // Round-trip first 5 items through Google Sheets rows
  const sheetRows = productsToRows(products.slice(0, 5));
  assert.equal(sheetRows.length, 6);
  const back = rowsToProducts(
    sheetRows.map((r) => r.map((c) => String(c))),
    products.slice(0, 5),
    '2026-01-01T00:00:00.000Z'
  );
  assert.equal(back.length, 5);
  assert.equal(back[0].code, products[0].code);
  assert.equal(back[0].price, products[0].price);
});

test('parsePriceCell handles formatted numbers and non-numeric Thai text', () => {
  assert.deepEqual(parsePriceCell('12,000.00'), { price: 12000, priceNote: null });
  assert.deepEqual(parsePriceCell('เช็คราคา'), { price: 0, priceNote: 'เช็คราคา' });
  assert.deepEqual(parsePriceCell(''), { price: 0, priceNote: null });
});

test('extractSpreadsheetId extracts valid IDs from URLs and raw IDs', () => {
  assert.equal(
    extractSpreadsheetId(
      'https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#gid=0'
    ),
    '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
  );
  assert.equal(
    extractSpreadsheetId('1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'),
    '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
  );
  assert.equal(extractSpreadsheetId('not a valid id'), null);
});

test('resolveTabMapping and bidirectional sheet row mappers round-trip customers, quotations, and users', () => {
  const mapping = resolveTabMapping(['Price list', 'ลูกค้า', 'USERS']);
  assert.equal(mapping.products, 'Price list');
  assert.equal(mapping.customers, 'ลูกค้า');
  assert.equal(mapping.users, 'USERS');
  assert.equal(mapping.quotations, 'QuotationHistory');

  const exactUserTabs = resolveTabMapping(['Price list', 'QuotationHistory', 'ลูกค้า', 'Users']);
  assert.deepEqual(exactUserTabs, {
    products: 'Price list',
    quotations: 'QuotationHistory',
    customers: 'ลูกค้า',
    backorders: 'รายการค้างส่ง',
    backorderImages: 'รูปภาพค้างส่ง',
    categoryRules: 'Category_Rules',
    users: 'Users',
  });

  const cRows = customersToRows([
    {
      id: 'c1',
      code: 'CUST-001',
      name: 'ร้านทดสอบ',
      address: 'กทม.',
      taxId: '0105551234567',
      phone: '02-000-0000',
      shipping: 'ขนส่งเอกชน',
      paymentTerm: '30',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ]);
  const cParsed = rowsToCustomers(cRows, []);
  assert.equal(cParsed.length, 1);
  assert.equal(cParsed[0].code, 'CUST-001');

  const qRows = quotationsToRows([
    {
      quoteNumber: 'QT6912001',
      date: '9 ธ.ค. 2569',
      customerId: 'CUST-001',
      customerName: 'ร้านทดสอบ',
      customerAddress: 'กทม.',
      customerTaxId: '0105551234567',
      customerContact: '02-000-0000',
      customerShipping: 'ขนส่งเอกชน',
      validDays: '30',
      paymentTerm: '30',
      note: 'ส่งด่วน',
      includeVat: true,
      grandTotal: 107,
      items: [],
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ]);
  const qParsed = rowsToQuotations(qRows.map((r) => r.map((c) => String(c))));
  assert.equal(qParsed.length, 1);
  assert.equal(qParsed[0].quoteNumber, 'QT6912001');
  assert.equal(qParsed[0].includeVat, true);
  assert.equal(qParsed[0].note, 'ส่งด่วน');

  const uRows = usersToRows([
    {
      id: 'u1',
      username: 'admin',
      password: 'secret',
      role: 'Super Admin',
      name: 'แอดมิน',
      status: 'Active',
    },
  ]);
  const uParsed = rowsToUsers(uRows, []);
  assert.equal(uParsed.length, 1);
  assert.equal(uParsed[0].role, 'Super Admin');

  const cells = productToRowCells({
    id: 'p1',
    code: '-',
    name: 'สินค้าทดสอบ',
    pkg: '-',
    unit: 'ชิ้น',
    price: 50,
    discount: '0%',
    cashPercent: '3%',
    note: '-',
    category: 'HARDWARE',
    updatedAt: '2026-01-01T00:00:00.000Z',
  });
  assert.equal(cells[0], '');
});

test('aliased and reordered headers parse accurately for QuotationHistory, ลูกค้า, and Users', () => {
  const custRows = [
    ['ชื่อลูกค้า / ร้านค้า', 'เบอร์โทรศัพท์', 'รหัสลูกค้า', 'การขนส่ง', 'เงื่อนไขการชำระเงิน', 'เลขประจำตัวผู้เสียภาษี', 'ที่อยู่'],
    ['บจก. สยามฮาร์ดแวร์', '02-111-2222', 'CUST-009', 'ขนส่งเอกชน', '30 วัน', '0105551234567', 'กทม.'],
  ];
  const custParsed = rowsToCustomers(custRows, []);
  assert.equal(custParsed.length, 1);
  assert.equal(custParsed[0].code, 'CUST-009');
  assert.equal(custParsed[0].name, 'บจก. สยามฮาร์ดแวร์');
  assert.equal(custParsed[0].phone, '02-111-2222');
  assert.equal(custParsed[0].taxId, '0105551234567');
  assert.equal(custParsed[0].paymentTerm, '30');

  const quoteRows = [
    ['Quotation No.', 'วันที่', 'ชื่อร้าน / ลูกค้า', 'ยอดสุทธิ (บาท)', 'ภาษี', 'รายการสินค้า'],
    ['QT6912010', '10 ธ.ค. 2569', '', '฿1,250.50', 'VAT 7%', '[{"code":"01-01-1001","name":"กลอน","qty":2,"customPrice":600}]'],
  ];
  const quoteParsed = rowsToQuotations(quoteRows);
  assert.equal(quoteParsed.length, 1);
  assert.equal(quoteParsed[0].quoteNumber, 'QT6912010');
  assert.equal(quoteParsed[0].customerName, '-');
  assert.equal(quoteParsed[0].grandTotal, 1250.5);
  assert.equal(quoteParsed[0].includeVat, true);
  assert.equal(quoteParsed[0].items.length, 1);
  assert.equal(quoteParsed[0].items[0].qty, 2);

  const userRows = [
    ['ชื่อผู้ใช้', 'รหัสผ่าน', 'สิทธิ์ (Role)', 'ชื่อ-นามสกุล', 'สถานะ'],
    ['boss', 'pw1', 'super_admin', 'ผู้บริหาร', 'Active'],
    ['temp', 'pw2', 'แอดมิน', 'พนักงานชั่วคราว', 'ระงับ'],
  ];
  const userParsed = rowsToUsers(userRows, []);
  assert.equal(userParsed.length, 2);
  assert.equal(userParsed[0].username, 'boss');
  assert.equal(userParsed[0].role, 'Super Admin');
  assert.equal(userParsed[0].status, 'Active');
  assert.equal(userParsed[1].role, 'Admin');
  assert.equal(userParsed[1].status, 'Inactive');
});



