import test from 'node:test';
import assert from 'node:assert/strict';
import {
  arabicNumberToThaiText,
  calculateQuotationLine,
  calculateQuotationTotals,
  computeExpiryDateLabel,
  createQuotationItemFromProduct,
  detectCategoryCode,
  getNextQuoteNumber,
  normalizeCashPercentColumn,
  normalizeDiscountColumn,
  normalizePaymentTermValue,
  normalizeValidDaysValue,
  parseThaiOrIsoDate,
  resolveSalesContactForUser,
  resolveSalesPhoneForUser,
} from './quotationMath';
import type { Product, QuotationItem } from './types';

test('detectCategoryCode categorizes products by prefix and Thai keywords', () => {
  assert.equal(detectCategoryCode('01-01-1001', 'กลอนเหล็ก ชุบโครเมียม'), 'HARDWARE');
  assert.equal(detectCategoryCode('18-07-0010', 'ใบเกรียงไม้สัก'), 'CONSTRUCTION');
  assert.equal(detectCategoryCode('04-02-0015', 'คีมล็อคปากตรง 10"'), 'TOOLS');
  assert.equal(detectCategoryCode('99-01-0001', 'ตลับเมตร 5 เมตร'), 'TOOLS');
});

test('normalizeDiscountColumn & normalizeCashPercentColumn handle decimals, text, net, and percentages', () => {
  assert.equal(normalizeDiscountColumn('net'), 'net');
  assert.equal(normalizeDiscountColumn('-'), '-');
  assert.equal(normalizeDiscountColumn('0.1'), '10%');
  assert.equal(normalizeDiscountColumn('15'), '15%');
  assert.equal(normalizeDiscountColumn(''), '0%');
  assert.equal(normalizeCashPercentColumn('0.03'), '3%');
  assert.equal(normalizeCashPercentColumn(''), '3%');
  assert.equal(normalizeCashPercentColumn('net'), '0%');
  assert.equal(normalizeCashPercentColumn('-'), '0%');
});

test('normalizePaymentTermValue & normalizeValidDaysValue map cash & credit days cleanly', () => {
  assert.equal(normalizePaymentTermValue('เงินสด'), 'เงินสด');
  assert.equal(normalizePaymentTermValue('เงินสด (มีส่วนลดเงินสด)'), 'เงินสด');
  assert.equal(normalizePaymentTermValue('cash'), 'เงินสด');
  assert.equal(normalizePaymentTermValue('COD'), 'เงินสด');
  assert.equal(normalizePaymentTermValue('0'), 'เงินสด');
  assert.equal(normalizePaymentTermValue('0 วัน'), 'เงินสด');
  assert.equal(normalizePaymentTermValue('60 วัน'), '60');
  assert.equal(normalizePaymentTermValue('90 วัน'), '90');
  assert.equal(normalizePaymentTermValue('โอนก่อนส่ง'), 'โอนก่อนส่ง');
  assert.equal(normalizePaymentTermValue(''), '30');
  assert.equal(normalizeValidDaysValue('45 วัน'), '45');
  assert.equal(normalizeValidDaysValue('60 days'), '60');
  assert.equal(normalizeValidDaysValue(''), '30');
});

test('normalizeRoleName maps legacy User/Users and Sale values to Sale', async () => {
  const { normalizeRoleName } = await import('./quotationMath.ts');
  assert.equal(normalizeRoleName('Users'), 'Sale');
  assert.equal(normalizeRoleName('User'), 'Sale');
  assert.equal(normalizeRoleName('Sale'), 'Sale');
  assert.equal(normalizeRoleName('sale'), 'Sale');
  assert.equal(normalizeRoleName(''), 'Sale');
  assert.equal(normalizeRoleName('Admin'), 'Admin');
  assert.equal(normalizeRoleName('super_admin'), 'Super Admin');
});

test('resolveSalesContactForUser and resolveSalesPhoneForUser return info for Sale and Admin, empty for Super Admin', () => {
  assert.equal(
    resolveSalesContactForUser({ role: 'Sale', name: 'พนักงานขาย ก', username: 'user1' }),
    'พนักงานขาย ก'
  );
  assert.equal(
    resolveSalesContactForUser({ role: 'Sale', name: '', username: 'user2' }),
    'user2'
  );
  assert.equal(
    resolveSalesContactForUser({ role: 'Admin', name: 'แอดมิน', username: 'staff1' }),
    'แอดมิน'
  );
  assert.equal(
    resolveSalesContactForUser({ role: 'Super Admin', name: 'ผู้ดูแลระบบสูงสุด', username: 'admin' }),
    ''
  );
  assert.equal(resolveSalesContactForUser(null), '');

  assert.equal(
    resolveSalesPhoneForUser({ role: 'Sale', phone: '081-234-5678' }),
    '081-234-5678'
  );
  assert.equal(
    resolveSalesPhoneForUser({ role: 'Admin', phone: ' 089-999-0000 ' }),
    '089-999-0000'
  );
  assert.equal(
    resolveSalesPhoneForUser({ role: 'Super Admin', phone: '080-000-0000' }),
    ''
  );
  assert.equal(resolveSalesPhoneForUser({ role: 'Sale', phone: '' }), '');
  assert.equal(resolveSalesPhoneForUser(null), '');
});

test('calculateQuotationLine applies cascading main discount, extra %, cash %, and free/dash modes', () => {
  const item: QuotationItem = {
    id: '1',
    productId: 'p1',
    code: '01-01-1001',
    name: 'กลอนเหล็ก',
    pkg: '1 : 20',
    unit: 'โหล',
    basePrice: 100,
    customPrice: 100,
    qty: 10,
    customDiscount: '10%',
    itemDiscVal: 5,
    statusMode: 'normal',
    includeCash: true,
    cashPercent: '3%',
    note: '-',
  };

  // 100 * 10 = 1000 -> -10% = 900 -> -5% = 855 -> -3% = 829.35
  const calc = calculateQuotationLine(item);
  assert.equal(calc.originalLine, 1000);
  assert.equal(Math.round(calc.lineTotal * 100) / 100, 829.35);

  const freeItem: QuotationItem = { ...item, statusMode: 'free' };
  assert.equal(calculateQuotationLine(freeItem).lineTotal, 0);

  const dashItem: QuotationItem = { ...item, statusMode: 'dash' };
  assert.equal(calculateQuotationLine(dashItem).lineTotal, 0);

  // Net cash items and negative/out-of-range inputs should stay safe
  const netCashProduct: Product = {
    id: 'p-net',
    code: '12-26-0002',
    name: 'ดอกไขควง',
    pkg: '1 : 10',
    unit: 'อัน',
    price: 55,
    discount: 'net',
    cashPercent: 'net',
    note: '-',
    category: 'TOOLS',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  const netItem = createQuotationItemFromProduct(netCashProduct, '30', 2);
  assert.equal(netItem.includeCash, false);
  assert.equal(calculateQuotationLine(netItem).lineTotal, 110);

  const clamped = calculateQuotationLine({
    ...item,
    customDiscount: '-10%',
    itemDiscVal: 150,
    customPrice: -50,
  });
  assert.equal(clamped.lineTotal, 0);
});

test('calculateQuotationTotals computes VAT 7% and Thai Baht text accurately', () => {
  const product: Product = {
    id: 'p1',
    code: '01-01-1001',
    name: 'กลอนเหล็ก',
    pkg: '1 : 20',
    unit: 'โหล',
    price: 65,
    discount: 'net',
    cashPercent: '3%',
    note: '-',
    category: 'HARDWARE',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  const item = createQuotationItemFromProduct(product, '30', 10);
  // 65 * 10 = 650 -> -3% = 630.50 -> +7% VAT = 674.635 -> 674.64
  const totals = calculateQuotationTotals([item], true);
  assert.equal(totals.beforeDiscount, 650);
  assert.equal(totals.subtotal, 630.5);
  assert.equal(totals.vatAmount, 44.14);
  assert.equal(totals.grandTotal, 674.64);
  assert.equal(arabicNumberToThaiText(674.64), 'หกร้อยเจ็ดสิบสี่บาทหกสิบสี่สตางค์');
  assert.equal(arabicNumberToThaiText(0), 'ศูนย์บาทถ้วน');
  assert.equal(arabicNumberToThaiText(21), 'ยี่สิบเอ็ดบาทถ้วน');
});

test('getNextQuoteNumber increments running number per Thai year & month', () => {
  const sampleDate = new Date('2026-11-15T10:00:00Z'); // 2569 -> 69, month 11 -> QT6911
  const next = getNextQuoteNumber(['QT6911001', 'QT6911004', 'QT6910099'], sampleDate);
  assert.equal(next, 'QT6911005');
});

test('parseThaiOrIsoDate and computeExpiryDateLabel compute expiry relative to document date', () => {
  const parsed = parseThaiOrIsoDate('1 พ.ย. 2569');
  assert.ok(parsed);
  assert.equal(parsed?.getFullYear(), 2026);
  assert.equal(parsed?.getMonth(), 10);
  assert.equal(parsed?.getDate(), 1);

  const expiry = computeExpiryDateLabel('1 พ.ย. 2569', '30');
  assert.ok(expiry.includes('ธ.ค.') && expiry.includes('2569'));
});
