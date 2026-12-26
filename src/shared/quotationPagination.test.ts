import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  A4_COL_WIDTHS,
  A4_ITEMS_PER_PAGE,
  buildPagedExportFilename,
  getAmountCellFontSizePx,
  paginateQuotationItems,
} from './quotationPagination';
import { LanguageProvider } from '../contexts/LanguageContext';
import { QuotationA4Sheet } from '../components/QuotationA4Sheet';
import { formatPrice } from './quotationMath';
import type { QuotationItem } from './types';

function makeItems(count: number, overrides?: (idx: number) => Partial<QuotationItem>): QuotationItem[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `item-${idx + 1}`,
    productId: `prod-${idx + 1}`,
    code: `P-${String(idx + 1).padStart(3, '0')}`,
    name: `สินค้าทดสอบรายการที่ ${idx + 1}`,
    pkg: '1/1',
    unit: 'ชิ้น',
    note: '',
    qty: 1,
    basePrice: 1000,
    customPrice: 1000,
    baseDiscount: '0%',
    customDiscount: '0%',
    itemDiscVal: 0,
    cashPercent: '0%',
    includeCash: false,
    statusMode: 'normal',
    ...overrides?.(idx),
  }));
}

function renderSheet(items: QuotationItem[], lang: 'th' | 'en' = 'th', includeVat = true): string {
  return renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(QuotationA4Sheet, {
        quoteNumber: 'QT-2026-0099',
        date: '26/12/2569',
        customerId: 'CUST-001',
        customerName: 'บริษัท ทดสอบ จำกัด',
        customerAddress: '123 ถ.สาธุประดิษฐ์ กรุงเทพฯ 10120',
        customerTaxId: '0105550000001',
        customerContact: '02-000-0000',
        customerShipping: 'รับเอง',
        validDays: '30',
        paymentTerm: '30',
        note: 'ส่งด่วน',
        includeVat,
        items,
        lang,
      })
    )
  );
}

test('A4_COL_WIDTHS sums to 100% with wider description and compact Extra column', () => {
  const totalPct = A4_COL_WIDTHS.reduce((sum, w) => sum + parseFloat(w.replace('%', '')), 0);
  assert.equal(Math.round(totalPct * 100) / 100, 100);
  assert.equal(A4_COL_WIDTHS[2], '28%'); // Description widened from 25.5%
  assert.equal(A4_COL_WIDTHS[6], '6.5%'); // Extra narrowed from 9%
  assert.equal(A4_COL_WIDTHS[8], '13%'); // Amount fits 999,999.99 comfortably
});

test('paginateQuotationItems splits 0, 1, 15, 16, 20, and 31 items accurately without blank pages', () => {
  assert.equal(A4_ITEMS_PER_PAGE, 15);

  const p0 = paginateQuotationItems([]);
  assert.equal(p0.length, 1);
  assert.equal(p0[0].items.length, 0);
  assert.equal(p0[0].isLastPage, true);

  const p1 = paginateQuotationItems(makeItems(1));
  assert.equal(p1.length, 1);
  assert.equal(p1[0].items.length, 1);
  assert.equal(p1[0].startIndex, 0);

  const p15 = paginateQuotationItems(makeItems(15));
  assert.equal(p15.length, 1);
  assert.equal(p15[0].items.length, 15);
  assert.equal(p15[0].isLastPage, true);

  const p16 = paginateQuotationItems(makeItems(16));
  assert.equal(p16.length, 2);
  assert.deepEqual(
    p16.map((p) => [p.pageNumber, p.totalPages, p.startIndex, p.items.length, p.isLastPage]),
    [
      [1, 2, 0, 15, false],
      [2, 2, 15, 1, true],
    ]
  );

  const p20 = paginateQuotationItems(makeItems(20));
  assert.equal(p20.length, 2);
  assert.deepEqual(
    p20.map((p) => [p.pageNumber, p.totalPages, p.startIndex, p.items.length, p.isLastPage]),
    [
      [1, 2, 0, 15, false],
      [2, 2, 15, 5, true],
    ]
  );

  const p31 = paginateQuotationItems(makeItems(31));
  assert.equal(p31.length, 3);
  assert.deepEqual(
    p31.map((p) => [p.pageNumber, p.totalPages, p.startIndex, p.items.length, p.isLastPage]),
    [
      [1, 3, 0, 15, false],
      [2, 3, 15, 15, false],
      [3, 3, 30, 1, true],
    ]
  );
});

test('getAmountCellFontSizePx keeps 999,999.99 at 12px and shrinks values above 1,000,000.00', () => {
  assert.equal(getAmountCellFontSizePx(formatPrice(0)), 12);
  assert.equal(getAmountCellFontSizePx(formatPrice(99999.99)), 12);
  assert.equal(getAmountCellFontSizePx(formatPrice(999999.99)), 12);
  assert.equal(getAmountCellFontSizePx(formatPrice(1000000)), 10.5);
  assert.equal(getAmountCellFontSizePx(formatPrice(1234567.89)), 10.5);
  assert.equal(getAmountCellFontSizePx(formatPrice(12345678.9)), 9.5);
  assert.equal(getAmountCellFontSizePx(formatPrice(123456789)), 9.5);
  assert.equal(getAmountCellFontSizePx(formatPrice(1234567890)), 8.5);
});

test('getUnitPriceCellFontSizePx shrinks large prices to stay inside the 10.5% column border', async () => {
  const { getUnitPriceCellFontSizePx } = await import('./quotationPagination');
  assert.equal(getUnitPriceCellFontSizePx(formatPrice(1250)), 12);
  assert.equal(getUnitPriceCellFontSizePx(formatPrice(99999.99)), 12);
  assert.equal(getUnitPriceCellFontSizePx(formatPrice(999999.99)), 10.5);
  assert.equal(getUnitPriceCellFontSizePx(formatPrice(1234567.89)), 9.5);
});

test('buildPagedExportFilename keeps single-page name and appends _pN for multi-page exports', () => {
  assert.equal(buildPagedExportFilename('QT-001.jpg', 1, 1), 'QT-001.jpg');
  assert.equal(buildPagedExportFilename('QT-001.jpg', 1, 2), 'QT-001_p1.jpg');
  assert.equal(buildPagedExportFilename('QT-001.jpg', 2, 2), 'QT-001_p2.jpg');
  assert.equal(buildPagedExportFilename('QT-001.png', 3, 3), 'QT-001_p3.png');
  assert.equal(buildPagedExportFilename('QT-001', 2, 2), 'QT-001_p2');
});

test('QuotationA4Sheet renders TH/EN headers, continuous numbers with free items, exact page counts, and 999,999.99 without truncation', () => {
  const thItems = makeItems(20, (idx) => {
    if (idx === 14) return { statusMode: 'free', name: 'สินค้าของแถม' };
    if (idx === 0) return { customPrice: 999999.99, qty: 1 };
    if (idx === 1) return { customPrice: 1234567.89, qty: 1 };
    return {};
  });

  const htmlTh = renderSheet(thItems, 'th', true);
  assert.equal((htmlTh.match(/data-a4-page="true"/g) || []).length, 2);
  assert.equal((htmlTh.match(/data-a4-row="true"/g) || []).length, 20);
  assert.ok(htmlTh.includes('>พิเศษ<'));
  assert.ok(!htmlTh.includes('ส่วนลดพิเศษ'));
  assert.ok(htmlTh.includes('หน้า 1/2'));
  assert.ok(htmlTh.includes('หน้า 2/2'));
  assert.equal((htmlTh.match(/data-a4-continued="true"/g) || []).length, 1);
  assert.ok(htmlTh.includes('มีต่อหน้าถัดไป'));
  // Totals/VAT/remarks/signatures appear ONLY once (on last page)
  assert.equal((htmlTh.match(/จำนวนเงินรวมทั้งสิ้น/g) || []).length, 1);
  assert.equal((htmlTh.match(/จำนวนภาษีมูลค่าเพิ่ม 7\.00%/g) || []).length, 1);
  assert.equal((htmlTh.match(/หมายเหตุ :/g) || []).length, 1);
  assert.equal((htmlTh.match(/ขอแสดงความนับถือ/g) || []).length, 1);
  // Same quote number appears once per page header (not duplicated in the footer)
  assert.equal((htmlTh.match(/QT-2026-0099/g) || []).length, 2);
  assert.ok(!htmlTh.includes('เลขที่ใบเสนอราคา QT-2026-0099'));
  // Free item counts as row 15 and next item continues as row 16
  assert.ok(htmlTh.includes('data-row-number="15"'));
  assert.ok(htmlTh.includes('(แถม)'));
  assert.ok(htmlTh.includes('data-row-number="16"'));
  // 999,999.99 at 12px and 1,234,567.89 auto-shrunk to 10.5px with full digits
  assert.ok(htmlTh.includes('font-size:12px') && htmlTh.includes('>999,999.99<'));
  assert.ok(htmlTh.includes('font-size:10.5px') && htmlTh.includes('>1,234,567.89<'));
  // Table font is 12px (no 10px table font left), signature dates >= 11px, and oversized Unit Price auto-shrinks to 9.5px
  assert.ok(!htmlTh.includes('font-size:10px'));
  assert.ok(htmlTh.includes('data-a4-price-cell="true" style="box-sizing:border-box;padding:5px 4px;text-align:right;font-weight:700;font-size:9.5px'));
  assert.ok(htmlTh.includes('font-size:11px;color:#475569">วันที่ 26/12/2569'));

  // 15 items exact -> 1 page only, NO "มีต่อหน้าถัดไป"
  const html15 = renderSheet(makeItems(15), 'th', true);
  assert.equal((html15.match(/data-a4-page="true"/g) || []).length, 1);
  assert.ok(html15.includes('หน้า 1/1'));
  assert.equal((html15.match(/data-a4-continued="true"/g) || []).length, 0);

  // 16 items -> 2 pages
  const html16 = renderSheet(makeItems(16), 'th', true);
  assert.equal((html16.match(/data-a4-page="true"/g) || []).length, 2);
  assert.ok(html16.includes('data-row-number="16"'));

  // 31 items in English -> 3 pages
  const html31En = renderSheet(makeItems(31), 'en', true);
  assert.equal((html31En.match(/data-a4-page="true"/g) || []).length, 3);
  assert.ok(html31En.includes('>Extra<'));
  assert.ok(html31En.includes('Page 1/3'));
  assert.ok(html31En.includes('Page 2/3'));
  assert.ok(html31En.includes('Page 3/3'));
  assert.equal((html31En.match(/Continued on next page/g) || []).length, 2);
  assert.equal((html31En.match(/Grand Total/g) || []).length, 1);
  assert.ok(html31En.includes('data-row-number="31"'));
});
