import test from 'node:test';
import assert from 'node:assert/strict';
import { canUseSmartPriceSearch, rankSmartProductMatches } from './smartSearch.ts';
import type { Product } from './types.ts';

test('canUseSmartPriceSearch restricts smart customer price memory to Super Admin and Admin', () => {
  assert.equal(canUseSmartPriceSearch('Super Admin'), true);
  assert.equal(canUseSmartPriceSearch('Admin'), true);
  assert.equal(canUseSmartPriceSearch('Sale'), false);
  assert.equal(canUseSmartPriceSearch(undefined), false);
});

const products: Product[] = [
  {
    id: 'p1',
    code: 'A-01',
    name: 'บานพับสแตนเลส',
    pkg: 'กล่อง',
    unit: 'ตัว',
    price: 100,
    discount: '10%',
    cashPercent: '3%',
    note: '-',
    category: 'HARDWARE',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'p2',
    code: 'A-02',
    name: 'สกรูเกลียวปล่อย',
    pkg: 'กล่อง',
    unit: 'กล่อง',
    price: 50,
    discount: '0%',
    cashPercent: '3%',
    note: '-',
    category: 'HARDWARE',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'p3',
    code: 'B-01',
    name: 'กลอนประตู',
    pkg: 'กล่อง',
    unit: 'ตัว',
    price: 120,
    discount: '0%',
    cashPercent: '3%',
    note: '-',
    category: 'HARDWARE',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

test('rankSmartProductMatches puts exact code and previously bought items first', () => {
  const historyMap = new Map([
    [
      'b-01',
      [
        {
          quoteNumber: 'QT6901001',
          date: '01/01/2569',
          unit: 'ตัว',
          basePrice: 120,
          customPrice: 110,
          customDiscount: '5%',
          itemDiscVal: 0,
          statusMode: 'normal' as const,
          includeCash: false,
          cashPercent: '3%',
          qty: 2,
          note: '-',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    ],
  ]);

  const ranked = rankSmartProductMatches([products[1], products[2]], historyMap, '01');
  assert.equal(ranked[0].code, 'B-01');
});

test('rankSmartProductMatches keeps exact match ahead of customer history match', () => {
  const historyMap = new Map([
    [
      'b-01',
      [
        {
          quoteNumber: 'QT6901001',
          date: '01/01/2569',
          unit: 'ตัว',
          basePrice: 120,
          customPrice: 110,
          customDiscount: '0%',
          itemDiscVal: 0,
          statusMode: 'normal' as const,
          includeCash: false,
          cashPercent: '3%',
          qty: 1,
          note: '-',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    ],
  ]);

  const ranked = rankSmartProductMatches([products[2], products[0]], historyMap, 'A-01');
  assert.equal(ranked[0].code, 'A-01');
});

test('searchProductsForSpotlight matches code/name, caps to 20 results, and gates history by role', async () => {
  const { searchProductsForSpotlight } = await import('./smartSearch.ts');

  const many: Product[] = Array.from({ length: 30 }, (_, i) => ({
    id: `m-${i}`,
    code: `C-${String(i).padStart(2, '0')}`,
    name: `สินค้าทดสอบ ${i}`,
    pkg: 'ลัง',
    unit: 'ชิ้น',
    price: 100 + i,
    discount: '0%',
    cashPercent: '3%',
    note: '-',
    category: 'HARDWARE',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }));

  // Default cap is 20
  assert.equal(searchProductsForSpotlight(many, '').length, 20);
  assert.equal(searchProductsForSpotlight(many, 'C-').length, 20);

  // Matches by Thai name and exact code
  const byName = searchProductsForSpotlight(products, 'กลอน');
  assert.equal(byName.length, 1);
  assert.equal(byName[0].code, 'B-01');

  const notFound = searchProductsForSpotlight(products, 'ไม่มีสินค้านี้อยู่แน่นอน');
  assert.equal(notFound.length, 0);

  // Role gating: Sale should not use customer purchase history ranking
  const historyMap = new Map([
    [
      'b-01',
      [
        {
          quoteNumber: 'QT6901001',
          date: '01/01/2569',
          unit: 'ตัว',
          basePrice: 120,
          customPrice: 110,
          customDiscount: '5%',
          itemDiscVal: 0,
          statusMode: 'normal' as const,
          includeCash: false,
          cashPercent: '3%',
          qty: 2,
          note: '-',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    ],
  ]);

  const adminRanked = searchProductsForSpotlight([products[1], products[2]], '0', {
    userRole: 'Admin',
    pastItemHistoryMap: historyMap,
  });
  assert.equal(adminRanked[0].code, 'B-01');

  const saleRanked = searchProductsForSpotlight([products[1], products[2]], '0', {
    userRole: 'Sale',
    pastItemHistoryMap: historyMap,
  });
  assert.equal(saleRanked[0].code, 'A-02');
});

test('getProductSearchIndexText and findProductMatchesWithLimit match code/name/note with early-exit cap', async () => {
  const { getProductSearchIndexText, findProductMatchesWithLimit } = await import('./smartSearch.ts');

  const sampleWithNote: Product[] = [
    ...products,
    {
      id: 'p4',
      code: 'D-99',
      name: 'เหล็กฉาก',
      pkg: 'เส้น',
      unit: 'เส้น',
      price: 250,
      discount: '0%',
      cashPercent: '3%',
      note: 'โปรพิเศษแพ็ก 10 เส้น',
      category: 'STEEL',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ];

  const indexed = getProductSearchIndexText(sampleWithNote[3]);
  assert.ok(indexed.includes('d-99'));
  assert.ok(indexed.includes('โปรพิเศษ'));
  assert.equal(getProductSearchIndexText(sampleWithNote[3]), indexed);

  const noteMatches = findProductMatchesWithLimit(sampleWithNote, 'โปรพิเศษ', 10);
  assert.equal(noteMatches.length, 1);
  assert.equal(noteMatches[0].code, 'D-99');

  const capped = findProductMatchesWithLimit(sampleWithNote, '-', 2);
  assert.equal(capped.length, 2);
});

