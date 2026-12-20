import test from 'node:test';
import assert from 'node:assert/strict';
import { canUseSmartPriceSearch, rankSmartProductMatches } from './smartSearch.ts';
import type { Product } from './types.ts';

test('canUseSmartPriceSearch restricts smart customer price memory to Super Admin and Admin', () => {
  assert.equal(canUseSmartPriceSearch('Super Admin'), true);
  assert.equal(canUseSmartPriceSearch('Admin'), true);
  assert.equal(canUseSmartPriceSearch('Users'), false);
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
