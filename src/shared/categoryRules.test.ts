import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCategoryCards, matchesCategoryCard } from './categoryRules.ts';
import { rowsToCategoryRules } from './sheetsSchema.ts';
import type { Product } from './types.ts';

const sampleProducts: Product[] = [
  {
    id: 'p1',
    code: '01-01-1001',
    name: 'กลอนเหล็ก ชุบโครเมียม CR 4"',
    pkg: '1:20',
    unit: 'โหล',
    price: 65,
    discount: 'net',
    cashPercent: '3%',
    note: '-',
    category: 'HARDWARE',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'p2',
    code: '18-07-0010',
    name: 'ใบเกรียงไม้สัก',
    pkg: '1:10',
    unit: 'โหล',
    price: 180,
    discount: 'net',
    cashPercent: '3%',
    note: '-',
    category: 'CONSTRUCTION',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'p3',
    code: '04-02-0015',
    name: 'คีมล็อคปากตรง 10"',
    pkg: '1:30',
    unit: 'อัน',
    price: 165,
    discount: '10%',
    cashPercent: '3%',
    note: '-',
    category: 'TOOLS',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

test('rowsToCategoryRules parses Category_Rules sheet with ประเภทสินค้าหลัก header', () => {
  const rows = [
    ['ประเภทสินค้าหลัก', 'คำอธิบาย', 'คำนำหน้ารหัส', 'คีย์เวิร์ด'],
    ['อุปกรณ์ประตูและฮาร์ดแวร์', 'กลอน กุญแจ บานพับ', '01', 'กลอน, บานพับ'],
    ['เครื่องมือก่อสร้าง', 'เกรียง ปูน', '18', 'เกรียง'],
    ['เครื่องมือช่าง', 'คีม ค้อน', '04', 'คีม'],
  ];

  const rules = rowsToCategoryRules(rows);
  assert.equal(rules.length, 3);
  assert.equal(rules[0].name, 'อุปกรณ์ประตูและฮาร์ดแวร์');
  assert.equal(rules[0].prefix, '01');
  assert.equal(rules[1].name, 'เครื่องมือก่อสร้าง');
  assert.equal(rules[2].name, 'เครื่องมือช่าง');
});

test('buildCategoryCards groups duplicate ประเภทสินค้าหลัก rows and counts matching products', () => {
  const rules = [
    { id: 'r1', name: 'กลุ่มงานประตู', prefix: '01', description: 'กลอนและกุญแจ' },
    { id: 'r2', name: 'กลุ่มงานประตู', keywords: 'บานพับ' },
    { id: 'r3', name: 'กลุ่มก่อสร้างและช่าง', prefix: '18, 04' },
  ];

  const cards = buildCategoryCards(rules, sampleProducts, 'th');
  assert.equal(cards.length, 2);
  assert.equal(cards[0].name, 'กลุ่มงานประตู');
  assert.equal(cards[0].count, 1);
  assert.equal(cards[1].name, 'กลุ่มก่อสร้างและช่าง');
  assert.equal(cards[1].count, 2);
  assert.equal(matchesCategoryCard(sampleProducts[0], cards[0]), true);
  assert.equal(matchesCategoryCard(sampleProducts[1], cards[0]), false);
});

test('buildCategoryCards falls back to MAIN_CATEGORIES when Category_Rules is empty', () => {
  const cards = buildCategoryCards([], sampleProducts, 'th');
  assert.equal(cards.length, 3);
  assert.equal(cards[0].key, 'HARDWARE');
  assert.equal(cards[0].count, 1);
  assert.equal(cards[1].key, 'CONSTRUCTION');
  assert.equal(cards[1].count, 1);
  assert.equal(cards[2].key, 'TOOLS');
  assert.equal(cards[2].count, 1);
});
