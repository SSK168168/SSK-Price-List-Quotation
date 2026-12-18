import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCategoryCards, matchesCategoryCard } from './categoryRules.ts';
import { rowCellsToProduct } from './csvPriceList.ts';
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
    category: 'อุปกรณ์ประตูและกลอน',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'p2',
    code: '01-01-1002',
    name: 'กลอนเหล็ก ชุบโครเมียม CR 5"',
    pkg: '1:20',
    unit: 'โหล',
    price: 75,
    discount: 'net',
    cashPercent: '3%',
    note: '-',
    category: 'อุปกรณ์ประตูและกลอน',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'p3',
    code: '18-07-0010',
    name: 'ใบเกรียงไม้สัก',
    pkg: '1:10',
    unit: 'โหล',
    price: 180,
    discount: 'net',
    cashPercent: '3%',
    note: '-',
    category: 'อุปกรณ์ก่อสร้าง',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'p4',
    code: '04-02-0015',
    name: 'คีมล็อคปากตรง 10"',
    pkg: '1:30',
    unit: 'อัน',
    price: 165,
    discount: '10%',
    cashPercent: '3%',
    note: '-',
    category: 'เครื่องมือช่าง',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

test('rowCellsToProduct preserves exact text from Price list Column I', () => {
  const row = ['10-01-0001', 'สายไฟ THW 1x2.5', '1 : 10', 'ม้วน', '550', 'net', '3%', '-', 'อุปกรณ์ไฟฟ้า'];
  const parsed = rowCellsToProduct(row, 2, '2026-01-01T00:00:00.000Z');
  assert.ok(parsed);
  assert.equal(parsed.category, 'อุปกรณ์ไฟฟ้า');
});

test('rowsToCategoryRules parses Category_Rules sheet with ประเภทสินค้าหลัก header', () => {
  const rows = [
    ['ประเภทสินค้าหลัก', 'คำอธิบาย', 'คำนำหน้ารหัส', 'คีย์เวิร์ด'],
    ['อุปกรณ์ประตูและฮาร์ดแวร์', 'กลอน กุญแจ บานพับ', '01', 'กลอน, บานพับ'],
    ['เครื่องมือก่อสร้าง', 'เกรียง ปูน', '18', 'เกรียง'],
  ];

  const rules = rowsToCategoryRules(rows);
  assert.equal(rules.length, 2);
  assert.equal(rules[0].name, 'อุปกรณ์ประตูและฮาร์ดแวร์');
});

test('buildCategoryCards sorts cards alphabetically ก-ฮ and places อื่นๆ last', () => {
  const withOthers: Product[] = [
    ...sampleProducts,
    { ...sampleProducts[0], id: 'p5', category: 'อื่นๆ' },
    { ...sampleProducts[0], id: 'p6', category: 'อื่นๆ' },
    { ...sampleProducts[0], id: 'p7', category: 'อื่นๆ' },
    { ...sampleProducts[0], id: 'p8', category: 'น็อต สกรู' },
  ];
  const cards = buildCategoryCards([], withOthers, 'th');
  assert.deepEqual(
    cards.map((c) => c.name),
    ['เครื่องมือช่าง', 'น็อต สกรู', 'อุปกรณ์ก่อสร้าง', 'อุปกรณ์ประตูและกลอน', 'อื่นๆ']
  );
  assert.equal(cards[0].count, 1);
  assert.equal(cards[3].count, 2);
  assert.equal(cards[4].count, 3);

  assert.equal(matchesCategoryCard(sampleProducts[3], cards[0]), true);
  assert.equal(matchesCategoryCard(sampleProducts[0], cards[0]), false);
});

test('buildCategoryCards translates legacy HARDWARE/CONSTRUCTION/TOOLS cleanly', () => {
  const legacy: Product[] = [
    { ...sampleProducts[0], category: 'HARDWARE' },
    { ...sampleProducts[2], category: 'CONSTRUCTION' },
    { ...sampleProducts[3], category: 'TOOLS' },
  ];
  const cards = buildCategoryCards([], legacy, 'th');
  assert.equal(cards.length, 3);
  assert.ok(cards.some((c) => c.name === 'ฮาร์ดแวร์' && c.count === 1));
  assert.ok(cards.some((c) => c.name === 'วัสดุก่อสร้างและไฟฟ้าประปา' && c.count === 1));
  assert.ok(cards.some((c) => c.name === 'เครื่องมือช่างและอุปกรณ์เซฟตี้' && c.count === 1));
});
