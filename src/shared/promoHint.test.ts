import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPackAdjustmentNotice,
  buildPromoFreeRowId,
  buildUnitBahtBadge,
  computeUnitBahtProjection,
  evaluatePromoForItem,
  findMandatoryPackMismatches,
  getInitialPromoPackQty,
  inspectNoteInterpretation,
  isQtyMultipleOfPack,
  parseBaseDiscountInfo,
  parseMandatoryPackRule,
  parsePkgInfo,
  parsePromoNote,
  reconcilePromoItems,
  resolvePercentDiscountStrategy,
  resolveTieredPercentStrategy,
  snapQtyToPack,
  stepQtyByPack,
} from './promoHint.ts';
import { calculateQuotationLine, calculateQuotationTotals } from './quotationMath.ts';
import type { Product, QuotationItem } from './types.ts';

function makeItem(overrides: Partial<QuotationItem> = {}): QuotationItem {
  return {
    id: overrides.id ?? 'item-1',
    productId: overrides.productId ?? 'prod-1',
    code: overrides.code ?? '01-01-1001',
    name: overrides.name ?? 'กลอนเหล็ก ชุบโครเมี่ยม CR 4"',
    pkg: overrides.pkg ?? '1 : 60',
    unit: overrides.unit ?? 'โหล',
    basePrice: overrides.basePrice ?? 65,
    customPrice: overrides.customPrice ?? 65,
    qty: overrides.qty ?? 1,
    customDiscount: overrides.customDiscount ?? '0%',
    itemDiscVal: overrides.itemDiscVal ?? 0,
    statusMode: overrides.statusMode ?? 'normal',
    includeCash: overrides.includeCash ?? true,
    cashPercent: overrides.cashPercent ?? '3%',
    note: overrides.note ?? '',
  };
}

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: overrides.id ?? 'prod-1',
    code: overrides.code ?? '01-01-1001',
    name: overrides.name ?? 'สินค้าทดสอบ',
    pkg: overrides.pkg ?? '1 : 40',
    unit: overrides.unit ?? 'ตัว',
    price: overrides.price ?? 150,
    discount: overrides.discount ?? '20%',
    cashPercent: overrides.cashPercent ?? '3%',
    note: overrides.note ?? '',
    category: overrides.category ?? 'HARDWARE',
    updatedAt: overrides.updatedAt ?? '',
  };
}

test('parsePkgInfo parses ratio and single-number packaging formats', () => {
  assert.deepEqual(parsePkgInfo('1 : 60'), { isRatio: true, first: 1, last: 60, isUnitOne: true });
  assert.deepEqual(parsePkgInfo('1 :60'), { isRatio: true, first: 1, last: 60, isUnitOne: true });
  assert.deepEqual(parsePkgInfo('6 : 24'), { isRatio: true, first: 6, last: 24, isUnitOne: false });
  assert.deepEqual(parsePkgInfo('50 : 500'), { isRatio: true, first: 50, last: 500, isUnitOne: false });
  assert.deepEqual(parsePkgInfo('48'), { isRatio: false, first: null, last: 48, isUnitOne: false });
  assert.deepEqual(parsePkgInfo('-'), { isRatio: false, first: null, last: null, isUnitOne: false });
});

test('ยกลัง 60 ที่ 47/48/50/60 (รวม typo "ยดลังลด")', () => {
  const at47 = evaluatePromoForItem('ยกลังลด 5%', '1 : 60', 'โหล', 47);
  assert.equal(at47?.parsed.kind, 'discount');
  assert.equal(at47?.discount?.rule.targetQty, 60);
  assert.equal(at47?.discount?.rule.discountPercent, 5);
  assert.equal(at47?.discount?.isNear, false);
  assert.equal(at47?.discount?.isQualified, false);

  const at48 = evaluatePromoForItem('ยกลังลด 5%', '1 : 60', 'โหล', 48);
  assert.equal(at48?.discount?.isNear, true);
  assert.equal(at48?.discount?.shortQty, 12);
  assert.equal(at48?.discount?.isQualified, false);

  const at50 = evaluatePromoForItem('ยกลังลด 5%', '1 : 60', 'โหล', 50);
  assert.equal(at50?.discount?.isNear, true);
  assert.equal(at50?.discount?.shortQty, 10);
  assert.equal(at50?.discount?.isQualified, false);

  const at60 = evaluatePromoForItem('ยกลังลด 5%', '1 : 60', 'โหล', 60);
  assert.equal(at60?.discount?.isNear, false);
  assert.equal(at60?.discount?.isQualified, true);

  // Common typo "ยดลังลด"
  const typo = evaluatePromoForItem('ยดลังลด 25%', '1 : 25', 'กิโล', 20);
  assert.equal(typo?.parsed.kind, 'discount');
  assert.equal(typo?.discount?.rule.targetQty, 25);
  assert.equal(typo?.discount?.rule.discountPercent, 25);
  assert.equal(typo?.discount?.isNear, true);
  assert.equal(typo?.discount?.shortQty, 5);
});

test('ยกกล่อง/ยกล่อง/ยกถุง/ยกห่อ/ยกมัด ลด N%: เฉพาะ pkg "1 : X"', () => {
  assert.equal(parsePromoNote('ยกกล่องลด 15%', '1 : 24', 'อัน')?.discountRule?.targetQty, 24);
  assert.equal(parsePromoNote('ยกล่องลด 10%', '1 : 12', 'อัน')?.discountRule?.targetQty, 12);
  assert.equal(parsePromoNote('ยกถุงลด 15%', '1 : 10', 'โหล')?.discountRule?.targetQty, 10);
  assert.equal(parsePromoNote('ยกห่อลด 5%', '1 : 50', 'อัน')?.discountRule?.targetQty, 50);
  assert.equal(parsePromoNote('ยกมัดลด 5%', '1 : 12', 'อัน')?.discountRule?.targetQty, 12);

  // pkg "6 : 24" -> text-only
  const boxNonOne = parsePromoNote('ยกกล่องลด 5%', '6 : 24', 'อัน');
  assert.equal(boxNonOne?.kind, 'textOnly');
  assert.equal(boxNonOne?.discountRule, null);
});

test('A <หน่วย> ลด N% และ A ลัง ลด N%', () => {
  const unitMatch = parsePromoNote('12 ใบ ลด 5%', '1 : 12', 'ใบ');
  assert.equal(unitMatch?.kind, 'discount');
  assert.equal(unitMatch?.discountRule?.targetQty, 12);

  const unitMismatch = parsePromoNote('6 ตัว ลด 20%', '1', 'อัน');
  assert.equal(unitMismatch?.kind, 'textOnly');

  const multiCarton = parsePromoNote('3 ลัง ลด 5%', '1 : 400', 'ใบ');
  assert.equal(multiCarton?.kind, 'discount');
  assert.equal(multiCarton?.discountRule?.targetQty, 1200);
  assert.equal(multiCarton?.discountRule?.discountPercent, 5);

  const parenCarton = parsePromoNote('( 50 ตัว ) 1 ลัง ลด 30%', '1 : 40', 'ห่อ');
  assert.equal(parenCarton?.kind, 'discount');
  assert.equal(parenCarton?.discountRule?.targetQty, 40);
  assert.equal(parenCarton?.discountRule?.discountPercent, 30);
});

test('5 แถม 1 ที่ 4/5/9/10', () => {
  const at4 = evaluatePromoForItem('5 แถม 1', '1 : 6', 'ตัว', 4);
  assert.equal(at4?.free?.earnedFreeQty, 0);
  assert.equal(at4?.free?.isNearNext, true);
  assert.equal(at4?.free?.shortQty, 1);
  assert.equal(at4?.free?.nextFreeQty, 1);

  const at5 = evaluatePromoForItem('5 แถม 1', '1 : 6', 'ตัว', 5);
  assert.equal(at5?.free?.earnedFreeQty, 1);
  assert.equal(at5?.free?.isNearNext, false);

  const at9 = evaluatePromoForItem('5 แถม 1', '1 : 6', 'ตัว', 9);
  assert.equal(at9?.free?.earnedFreeQty, 1);
  assert.equal(at9?.free?.remainderQty, 4);
  assert.equal(at9?.free?.isNearNext, true);
  assert.equal(at9?.free?.shortQty, 1);
  assert.equal(at9?.free?.totalIfToppedUp, 2);

  const at10 = evaluatePromoForItem('5 แถม 1', '1 : 6', 'ตัว', 10);
  assert.equal(at10?.free?.earnedFreeQty, 2);
  assert.equal(at10?.free?.isNearNext, false);
});

test('10 แถม 2 ที่ 8/20 และ 60 แถม 20 ที่ 48/60', () => {
  const t10_8 = evaluatePromoForItem('10 แถม 2', '1 : 12', 'ใบ', 8);
  assert.equal(t10_8?.free?.earnedFreeQty, 0);
  assert.equal(t10_8?.free?.isNearNext, true);
  assert.equal(t10_8?.free?.shortQty, 2);
  assert.equal(t10_8?.free?.nextFreeQty, 2);

  const t10_20 = evaluatePromoForItem('10 แถม 2', '1 : 12', 'ใบ', 20);
  assert.equal(t10_20?.free?.earnedFreeQty, 4);
  assert.equal(t10_20?.free?.isNearNext, false);

  const t60_48 = evaluatePromoForItem('60 แถม 20', '1 : 60', 'อัน', 48);
  assert.equal(t60_48?.free?.earnedFreeQty, 0);
  assert.equal(t60_48?.free?.isNearNext, true);
  assert.equal(t60_48?.free?.shortQty, 12);
  assert.equal(t60_48?.free?.nextFreeQty, 20);

  const t60_60 = evaluatePromoForItem('60 แถม 20', '1 : 60', 'อัน', 60);
  assert.equal(t60_60?.free?.earnedFreeQty, 20);
  assert.equal(t60_60?.free?.isNearNext, false);
});

test('multi-tier and unparseable notes handle resolved tiers vs textOnly, and non-promo returns null', () => {
  const m1 = parsePromoNote('6ชุดลด40%ยกลังลด45%', '6 : 24', 'ชุด');
  assert.equal(m1?.kind, 'discount');
  assert.equal(m1?.discountTiers.length, 2);
  assert.equal(m1?.discountTiers[0].targetQty, 6);
  assert.equal(m1?.discountTiers[0].discountPercent, 40);
  assert.equal(m1?.discountTiers[1].targetQty, 24);
  assert.equal(m1?.discountTiers[1].discountPercent, 45);

  const m2 = parsePromoNote('6ชุดลด25%ยกลังตาม5%', '6 : 24', 'ชุด');
  assert.equal(m2?.kind, 'discount');
  assert.equal(m2?.discountTiers.length, 2);
  assert.equal(m2?.discountTiers[0].targetQty, 6);
  assert.equal(m2?.discountTiers[0].discountPercent, 25);
  assert.equal(m2?.discountTiers[1].targetQty, 24);
  assert.equal(m2?.discountTiers[1].discountPercent, 5);
  assert.equal(m2?.discountTiers[1].isFollowExtra, true);

  // Unresolved tier (pkg "1" has no a:b carton ratio) -> must fall back to textOnly (never guess)
  assert.equal(parsePromoNote('6ชุดลด40%ยกลังลด45%', '1', 'ชุด')?.kind, 'textOnly');
  // ยกลัง/A ลัง must also require a:b format
  assert.equal(parsePromoNote('ยกลังลด 5%', '48', 'โหล')?.kind, 'textOnly');
  assert.equal(parsePromoNote('ยกลังลด 5% สินค้าพิเศษ', '1', 'ม้วน')?.kind, 'textOnly');
  assert.equal(parsePromoNote('แถม', '1', 'กระป๋อง')?.kind, 'textOnly');
  assert.equal(parsePromoNote('รูกลม/รูสไลด์', '1 : 20', 'แผ่น'), null);
  assert.equal(parsePromoNote('-', '1 : 20', 'แผ่น'), null);
});

test('combined freebie and discount rule parses both and applies concurrently from billed qty', () => {
  const both = parsePromoNote('11 แถม 1 ยกกล่องลด 15%', '1 : 24', 'ตัว');
  assert.equal(both?.kind, 'both');
  assert.equal(both?.freeRule?.buyQty, 11);
  assert.equal(both?.freeRule?.freeQty, 1);
  assert.equal(both?.discountRule?.targetQty, 24);
  assert.equal(both?.discountRule?.discountPercent, 15);
});

test('65 x 60 ลดพิเศษ 5% เงินสด 3% = 3,593.85 (via unchanged quotationMath.ts)', () => {
  const item = makeItem({
    qty: 60,
    basePrice: 65,
    customPrice: 65,
    customDiscount: '0%',
    itemDiscVal: 5,
    includeCash: true,
    cashPercent: '3%',
    statusMode: 'normal',
  });
  const calc = calculateQuotationLine(item);
  assert.equal(Math.round(calc.lineTotal * 100) / 100, 3593.85);
});

// ---------------------------------------------------------------------------
// Overlapping Discount Strategy Tests (Part 1)
// ---------------------------------------------------------------------------

test('แก้ส่วนลดโปรซ้อนกัน (40 x 150 เงินสด 3%): B=20 N=3 ได้ 4,516.32 และ B=20 N=30 ได้ 4,074.00', () => {
  // Case 1: B=20%, N=3% (N < B -> keep B=20%, itemDiscVal=3)
  const itemLowN = makeItem({
    id: 'ov-1',
    pkg: '1 : 40',
    unit: 'ตัว',
    qty: 40,
    basePrice: 150,
    customPrice: 150,
    customDiscount: '20%',
    itemDiscVal: 0,
    includeCash: true,
    cashPercent: '3%',
    note: 'ยกลังลด 3%',
  });
  const r1 = reconcilePromoItems([itemLowN], {});
  assert.equal(r1.items[0].customDiscount, '20%');
  assert.equal(r1.items[0].itemDiscVal, 3);
  assert.equal(r1.tracking['ov-1'].appliedPromoBadgeTh, 'ลดเพิ่ม 3%');
  assert.equal(Math.round(calculateQuotationLine(r1.items[0]).lineTotal * 100) / 100, 4516.32);

  // Drop qty below target -> returns to B=20% and extra=0
  const r1Drop = reconcilePromoItems([{ ...r1.items[0], qty: 30 }], r1.tracking);
  assert.equal(r1Drop.items[0].customDiscount, '20%');
  assert.equal(r1Drop.items[0].itemDiscVal, 0);
  assert.equal(r1Drop.notices[0]?.kind, 'discount_removed');

  // Case 2: B=20%, N=30% (N > B -> customDiscount='30%', itemDiscVal=0)
  const itemHighN = makeItem({
    id: 'ov-2',
    pkg: '1 : 40',
    unit: 'ตัว',
    qty: 40,
    basePrice: 150,
    customPrice: 150,
    customDiscount: '20%',
    itemDiscVal: 0,
    includeCash: true,
    cashPercent: '3%',
    note: 'ยกลังลด 30%',
  });
  const r2 = reconcilePromoItems([itemHighN], {});
  assert.equal(r2.items[0].customDiscount, '30%');
  assert.equal(r2.items[0].itemDiscVal, 0);
  assert.equal(r2.tracking['ov-2'].appliedPromoBadgeTh, 'เปลี่ยนจาก 20% เป็น 30%');
  assert.equal(Math.round(calculateQuotationLine(r2.items[0]).lineTotal * 100) / 100, 4074.0);

  // Drop qty below target -> restores customDiscount to 20% and itemDiscVal to 0
  const r2Drop = reconcilePromoItems([{ ...r2.items[0], qty: 39 }], r2.tracking);
  assert.equal(r2Drop.items[0].customDiscount, '20%');
  assert.equal(r2Drop.items[0].itemDiscVal, 0);
  assert.equal(r2Drop.notices[0]?.kind, 'discount_removed');
});

test('กฎคำสำคัญ "เพิ่ม"/"อีก", "เหลือ"/"เป็น", B=net/0, N===B, และ B เป็นบาท', () => {
  // 1) "เพิ่ม" / "อีก" -> always keep B and put N in itemDiscVal (even when N > B)
  const ruleAdd1 = parsePromoNote('ยกลังลดเพิ่ม 25%', '1 : 40', 'ตัว')!.discountRule!;
  assert.equal(ruleAdd1.modifier, 'add');
  const stratAdd1 = resolvePercentDiscountStrategy('20%', ruleAdd1);
  assert.equal(stratAdd1.action, 'extra');
  if (stratAdd1.action === 'extra') {
    assert.equal(stratAdd1.targetCustomDiscount, '20%');
    assert.equal(stratAdd1.targetItemDiscVal, 25);
    assert.equal(stratAdd1.badgeTh, 'ลดเพิ่ม 25%');
  }

  const ruleAdd2 = parsePromoNote('ยกลังลดอีก 3%', '1 : 40', 'ตัว')!.discountRule!;
  assert.equal(ruleAdd2.modifier, 'add');

  // 2) "เหลือ" / "เป็น" -> replace B with N% and itemDiscVal=0 (even when N < B)
  const ruleRep1 = parsePromoNote('ยกลังลดเหลือ 15%', '1 : 40', 'ตัว')!.discountRule!;
  assert.equal(ruleRep1.modifier, 'replace');
  const stratRep1 = resolvePercentDiscountStrategy('20%', ruleRep1);
  assert.equal(stratRep1.action, 'replace');
  if (stratRep1.action === 'replace') {
    assert.equal(stratRep1.targetCustomDiscount, '15%');
    assert.equal(stratRep1.targetItemDiscVal, 0);
    assert.equal(stratRep1.badgeTh, 'เปลี่ยนจาก 20% เป็น 15%');
  }

  const ruleRep2 = parsePromoNote('ยกลังลดเป็น 30%', '1 : 40', 'ตัว')!.discountRule!;
  assert.equal(ruleRep2.modifier, 'replace');

  // 3) B is net or 0 -> keep customDiscount, set itemDiscVal = N
  const rulePlain = parsePromoNote('ยกลังลด 5%', '1 : 60', 'โหล')!.discountRule!;
  const stratNet = resolvePercentDiscountStrategy('net', rulePlain);
  assert.equal(stratNet.action, 'extra');
  if (stratNet.action === 'extra') {
    assert.equal(stratNet.targetCustomDiscount, 'net');
    assert.equal(stratNet.targetItemDiscVal, 5);
  }

  // 4) N === B -> do NOT modify discounts, return 'equal'
  const ruleEq = parsePromoNote('ยกลังลด 20%', '1 : 40', 'ตัว')!.discountRule!;
  const stratEq = resolvePercentDiscountStrategy('20%', ruleEq);
  assert.equal(stratEq.action, 'equal');
  const rEq = reconcilePromoItems(
    [makeItem({ id: 'eq-1', pkg: '1 : 40', qty: 40, customDiscount: '20%', itemDiscVal: 0, note: 'ยกลังลด 20%' })],
    {}
  );
  assert.equal(rEq.changed, false);
  assert.equal(rEq.items[0].customDiscount, '20%');
  assert.equal(rEq.items[0].itemDiscVal, 0);

  // 5) B is Baht amount (e.g. "100 บาท" or "250") -> textOnly, never auto-apply
  assert.equal(parseBaseDiscountInfo('100 บาท').isAmount, true);
  assert.equal(resolvePercentDiscountStrategy('100 บาท', rulePlain).action, 'textOnly');
  const rBahtB = reconcilePromoItems(
    [makeItem({ id: 'bahtb-1', pkg: '1 : 60', qty: 60, customDiscount: '100 บาท', itemDiscVal: 0, note: 'ยกลังลด 5%' })],
    {}
  );
  assert.equal(rBahtB.changed, false);
  assert.equal(rBahtB.items[0].customDiscount, '100 บาท');
  assert.equal(rBahtB.items[0].itemDiscVal, 0);
});

test('เปิดใบเดิมซ้ำต้องไม่ลดซ้อนอีก และคืนค่า B เดิมได้เมื่อมีข้อมูลสินค้าอ้างอิง', () => {
  const catalog = [makeProduct({ id: 'p-10', code: '01-05-1102', discount: '15%', note: 'ยกลังลด 20%' })];
  const reopenedReplaced = makeItem({
    id: 'saved-1',
    productId: 'p-10',
    code: '01-05-1102',
    pkg: '1 : 50',
    qty: 50,
    customDiscount: '20%', // already replaced from 15% -> 20%
    itemDiscVal: 0,
    note: 'ยกลังลด 20%',
  });
  const res1 = reconcilePromoItems([reopenedReplaced], {}, { catalogProducts: catalog });
  assert.equal(res1.changed, false);
  assert.equal(res1.items[0].customDiscount, '20%');
  assert.equal(res1.items[0].itemDiscVal, 0);
  assert.equal(res1.tracking['saved-1'].appliedMode, 'replace');
  assert.equal(res1.tracking['saved-1'].originalCustomDiscount, '15%');

  // Drop qty below 50 -> restores to original 15%
  const resDrop = reconcilePromoItems([{ ...res1.items[0], qty: 40 }], res1.tracking, {
    catalogProducts: catalog,
  });
  assert.equal(resDrop.items[0].customDiscount, '15%');
  assert.equal(resDrop.items[0].itemDiscVal, 0);
});

// ---------------------------------------------------------------------------
// Baht-per-unit Carton Discount Tests (Part 2)
// ---------------------------------------------------------------------------

test('อ่านหมายเหตุลดเป็นบาทต่อหน่วยหลากหลายรูปแบบ และตรวจหน่วยหลัง "ต่อ"', () => {
  const r1 = parsePromoNote('ยกลังลด 0.5.- ต่อม้วน', '50 : 500', 'ม้วน');
  assert.equal(r1?.kind, 'discount');
  assert.equal(r1?.discountRule?.discountType, 'unitBaht');
  assert.equal(r1?.discountRule?.amountPerUnit, 0.5);
  assert.equal(r1?.discountRule?.targetQty, 500);

  const r2 = parsePromoNote('ยกลังลด0.5บาท', '50 : 500', 'ม้วน');
  assert.equal(r2?.discountRule?.discountType, 'unitBaht');
  assert.equal(r2?.discountRule?.amountPerUnit, 0.5);

  const r3 = parsePromoNote('ยกลังลด ฿ 1.25', '1 : 60', 'อัน');
  assert.equal(r3?.discountRule?.discountType, 'unitBaht');
  assert.equal(r3?.discountRule?.amountPerUnit, 1.25);
  assert.equal(r3?.discountRule?.targetQty, 60);

  // Mismatched unit after "ต่อ" -> textOnly
  const mismatch = parsePromoNote('ยกลังลด 0.5.- ต่ออัน', '50 : 500', 'ม้วน');
  assert.equal(mismatch?.kind, 'textOnly');
  assert.equal(mismatch?.discountRule, null);
});

test('โปรลดเป็นบาทต่อหน่วย (ราคา 21 ลด 0.5 เงินสด 3%, pkg 50:500): 399 / 400 / 499 / 500 / กลับ 499', () => {
  const baseTape = makeItem({
    id: 'tape-1',
    code: '01-25-0104',
    name: 'เทปพันสายไฟ',
    pkg: '50 : 500',
    unit: 'ม้วน',
    basePrice: 21,
    customPrice: 21,
    customDiscount: 'net',
    itemDiscVal: 0,
    includeCash: true,
    cashPercent: '3%',
    note: 'ยกลังลด 0.5.- ต่อม้วน',
  });

  // 399 -> no near warning
  const ev399 = evaluatePromoForItem(baseTape.note, baseTape.pkg, baseTape.unit, 399);
  assert.equal(ev399?.discount?.isNear, false);
  assert.equal(ev399?.discount?.isQualified, false);

  // 400 -> near warning (short 100), new price 20.50, before/after projection
  const ev400 = evaluatePromoForItem(baseTape.note, baseTape.pkg, baseTape.unit, 400);
  assert.equal(ev400?.discount?.isNear, true);
  assert.equal(ev400?.discount?.shortQty, 100);
  const proj400 = computeUnitBahtProjection(baseTape, ev400!.discount!.rule);
  assert.equal(proj400.newPrice, 20.5);
  assert.equal(proj400.beforeTotalAtTarget, 10185.0);
  assert.equal(proj400.afterTotalAtTarget, 9942.5);

  // 499 -> near warning (short 1)
  const ev499 = evaluatePromoForItem(baseTape.note, baseTape.pkg, baseTape.unit, 499);
  assert.equal(ev499?.discount?.isNear, true);
  assert.equal(ev499?.discount?.shortQty, 1);

  // 500 -> customPrice becomes 20.50, lineTotal = 9,942.50, discount & extra untouched
  const rec500 = reconcilePromoItems([{ ...baseTape, qty: 500 }], {});
  assert.equal(rec500.items[0].customPrice, 20.5);
  assert.equal(rec500.items[0].customDiscount, 'net');
  assert.equal(rec500.items[0].itemDiscVal, 0);
  assert.equal(rec500.tracking['tape-1'].appliedPromoBadgeTh, 'ยกลังลด 0.5 บาท (จาก 21.00)');
  assert.equal(Math.round(calculateQuotationLine(rec500.items[0]).lineTotal * 100) / 100, 9942.5);

  // Re-run / reopen at 500 -> MUST NOT subtract 0.5 again (stays 20.50!)
  const recReopen = reconcilePromoItems([rec500.items[0]], {});
  assert.equal(recReopen.changed, false);
  assert.equal(recReopen.items[0].customPrice, 20.5);
  assert.equal(recReopen.tracking['tape-1'].originalPrice, 21);

  // Drop qty back to 499 -> restores customPrice to 21.00 and emits notice
  const rec499 = reconcilePromoItems([{ ...rec500.items[0], qty: 499 }], rec500.tracking);
  assert.equal(rec499.items[0].customPrice, 21);
  assert.equal(rec499.notices[0]?.kind, 'discount_removed');

  // Manual price edit -> NEVER overwrite, and newPrice clamps to >= 0
  const manualPriceItem = makeItem({
    ...baseTape,
    id: 'tape-manual',
    qty: 500,
    basePrice: 21,
    customPrice: 19,
  });
  const recManual = reconcilePromoItems([manualPriceItem], {});
  assert.equal(recManual.items[0].customPrice, 19);
  assert.equal(recManual.tracking['tape-manual'].appliedMode ?? null, null);

  // Never negative price (e.g., price 0.2 - 0.5 = 0.00)
  const lowPriceItem = makeItem({
    ...baseTape,
    id: 'tape-low',
    qty: 500,
    basePrice: 0.2,
    customPrice: 0.2,
  });
  const recLow = reconcilePromoItems([lowPriceItem], {});
  assert.equal(recLow.items[0].customPrice, 0);
  assert.equal(buildUnitBahtBadge(ev400!.discount!.rule, 0.2).th, 'ยกลังลด 0.5 บาท (จาก 0.20)');
});

test('reconcilePromoItems handles auto-free add, update, dismiss, remove, and saved-quote deduplication', () => {
  const r1 = reconcilePromoItems([makeItem({ id: 'm1', note: '5 แถม 1', pkg: '1 : 6', qty: 5 })], {});
  assert.equal(r1.items.length, 2);
  assert.equal(r1.items[1].id, buildPromoFreeRowId('m1'));
  assert.equal(r1.items[1].statusMode, 'free');
  assert.equal(r1.items[1].qty, 1);

  const r2 = reconcilePromoItems([{ ...r1.items[0], qty: 10 }, r1.items[1]], r1.tracking);
  assert.equal(r2.items.length, 2);
  assert.equal(r2.items[1].qty, 2);

  const tDismiss = { ...r2.tracking, m1: { ...r2.tracking.m1, dismissedFreeAtQty: 10 } };
  const r3 = reconcilePromoItems([r2.items[0]], tDismiss);
  assert.equal(r3.items.length, 1);

  const r4 = reconcilePromoItems([{ ...r2.items[0], qty: 11 }], r3.tracking);
  assert.equal(r4.items.length, 2);
  assert.equal(r4.items[1].qty, 2);

  const r5 = reconcilePromoItems([{ ...r4.items[0], qty: 4 }, r4.items[1]], r4.tracking);
  assert.equal(r5.items.length, 1);
  assert.equal(r5.notices[0]?.kind, 'free_removed');

  const savedItems: QuotationItem[] = [
    makeItem({ id: 'loaded-1', code: '01-01-9999', note: '5 แถม 1', pkg: '1 : 6', qty: 5 }),
    makeItem({ id: 'loaded-2', code: '01-01-9999', statusMode: 'free', qty: 1, includeCash: false }),
  ];
  const r6 = reconcilePromoItems(savedItems, {});
  assert.equal(r6.items.length, 2);
});

test('reconcilePromoItems handles auto-discount, manual override protection, dismissal, and withdrawal', () => {
  const r1 = reconcilePromoItems([makeItem({ id: 'd1', note: 'ยกลังลด 5%', pkg: '1 : 60', qty: 60, itemDiscVal: 0 })], {});
  assert.equal(r1.items[0].itemDiscVal, 5);
  assert.equal(r1.tracking.d1.appliedDiscountPct, 5);

  const r2 = reconcilePromoItems([{ ...r1.items[0], qty: 50 }], r1.tracking);
  assert.equal(r2.items[0].itemDiscVal, 0);
  assert.equal(r2.notices[0]?.kind, 'discount_removed');

  const r3 = reconcilePromoItems([makeItem({ id: 'd2', note: 'ยกลังลด 5%', pkg: '1 : 60', qty: 60, itemDiscVal: 10 })], {});
  assert.equal(r3.items[0].itemDiscVal, 10);
  assert.equal(r3.tracking.d2.appliedDiscountPct ?? null, null);

  const r4 = reconcilePromoItems(
    [makeItem({ id: 'd3', note: 'ยกลังลด 5%', pkg: '1 : 60', qty: 60, itemDiscVal: 0 })],
    { d3: { dismissedDiscountAtQty: 60 } }
  );
  assert.equal(r4.items[0].itemDiscVal, 0);

  const r5 = reconcilePromoItems(
    [makeItem({ id: 'd3', note: 'ยกลังลด 5%', pkg: '1 : 60', qty: 61, itemDiscVal: 0 })],
    r4.tracking
  );
  assert.equal(r5.items[0].itemDiscVal, 5);
});

test('บังคับจำนวน: ขายยกกล่อง pkg "1 : 200" เลือกได้ 200, พิมพ์ 201 ได้ 400', () => {
  const rule = parseMandatoryPackRule('ขายยกกล่อง', '1 : 200', 'ตัว');
  assert.equal(rule?.status, 'enforced');
  assert.equal(rule?.packSize, 200);
  assert.equal(rule?.badgeTh, 'ขายยกกล่อง 200 ตัว');

  assert.equal(getInitialPromoPackQty('ขายยกกล่อง', '1 : 200', 'ตัว'), 200);
  const snapped = snapQtyToPack(201, rule!.packSize!);
  assert.equal(snapped.nextQty, 400);
  assert.equal(snapped.adjusted, true);

  const exact = snapQtyToPack(400, rule!.packSize!);
  assert.equal(exact.nextQty, 400);
  assert.equal(exact.adjusted, false);
});

test('บังคับจำนวน: ขายยกกล่อง 50 อัน พิมพ์ 60 ได้ 100 และแจ้งข้อความปรับจำนวน', () => {
  const rule = parseMandatoryPackRule('ขายยกกล่อง 50 อัน', '1 : 50', 'อัน');
  assert.equal(rule?.status, 'enforced');
  assert.equal(rule?.sourceStep, 1);
  assert.equal(rule?.packSize, 50);
  assert.equal(rule?.badgeTh, 'ขายยกกล่อง 50 อัน');

  const snapped = snapQtyToPack(60, rule!.packSize!);
  assert.equal(snapped.nextQty, 100);
  assert.equal(snapped.adjusted, true);

  const msg = buildPackAdjustmentNotice('ขอพัดลม', rule!, 60, 100);
  assert.ok(msg.th.includes('สินค้านี้ขายยกกล่อง (50) ปรับจาก 60 เป็น 100'));
});

test('บังคับจำนวน: pkg "1" และหาแพ็กไม่ได้ ไม่เปลี่ยนจำนวนและมีคำเตือน', () => {
  const r1 = parseMandatoryPackRule('ขายยกมัด', '1', 'เส้น');
  assert.equal(r1?.status, 'warning');
  assert.equal(r1?.packSize, null);
  assert.ok(r1?.warningTh);
  assert.equal(getInitialPromoPackQty('ขายยกมัด', '1', 'เส้น'), 1);

  // ขายยกห่อ แต่ pkg เป็น 50 : 500 (ไม่ใช่ 1 : X) -> เตือน ห้ามเดา
  const r2 = parseMandatoryPackRule('ขายยกห่อ', '50 : 500', 'เส้น');
  assert.equal(r2?.status, 'warning');
  assert.equal(r2?.packSize, null);
  assert.equal(getInitialPromoPackQty('ขายยกห่อ', '50 : 500', 'เส้น'), 1);

  // หน่วยในหมายเหตุไม่ตรงกับหน่วยสินค้า -> เตือน ห้ามเดา
  const r3 = parseMandatoryPackRule('ขายยกกล่อง 50 อัน', '1 : 50', 'ตัว');
  assert.equal(r3?.status, 'warning');
  assert.equal(r3?.warningReason, 'unit-mismatch');
  assert.equal(r3?.packSize, null);
});

test('ลำดับการหาขนาดแพ็ก 1-6, เว้นวรรค/ไม่เว้นวรรค, และยกกล่องลด N% ที่ไม่มีคำว่าขาย', () => {
  // "ยกกล่องลด N%" ไม่มีคำว่า "ขาย" -> ไม่บังคับจำนวน
  assert.equal(parseMandatoryPackRule('ยกกล่องลด 15%', '1 : 24', 'ตัว'), null);
  assert.equal(parseMandatoryPackRule('ยกลังลด 5%', '1 : 60', 'โหล'), null);
  assert.equal(parseMandatoryPackRule('ขาย 5 แถม 1', '1 : 6', 'อัน'), null);

  // ลำดับ 1: เลขในหมายเหตุ เช่น "25 ใบ ไม่แบ่ง" และแบบมี/ไม่มีเว้นวรรค
  const p1 = parseMandatoryPackRule('25 ใบ ไม่แบ่ง', '1 : 25', 'ใบ');
  assert.equal(p1?.status, 'enforced');
  assert.equal(p1?.sourceStep, 1);
  assert.equal(p1?.packSize, 25);
  assert.equal(p1?.badgeTh, '25 ใบ ไม่แบ่ง');

  const pNoSpace = parseMandatoryPackRule('ขายยกถุง', '1 : 100', 'ตัว');
  assert.equal(pNoSpace?.status, 'enforced');
  assert.equal(pNoSpace?.sourceStep, 5);
  assert.equal(pNoSpace?.packSize, 100);

  const pWithSpace = parseMandatoryPackRule('ขาย ยก กล่อง 50 อัน', '1 : 50', 'อัน');
  assert.equal(pWithSpace?.status, 'enforced');
  assert.equal(pWithSpace?.packSize, 50);

  // ลำดับ 2: unit ของสินค้าตรงกับคำในหมายเหตุ -> แพ็ก = 1
  const p2 = parseMandatoryPackRule('ขายยกกล่อง', '1 : 24', 'กล่อง');
  assert.equal(p2?.status, 'enforced');
  assert.equal(p2?.sourceStep, 2);
  assert.equal(p2?.packSize, 1);

  const p2Carton = parseMandatoryPackRule('ขายยกลัง', '1', 'ลัง');
  assert.equal(p2Carton?.status, 'enforced');
  assert.equal(p2Carton?.sourceStep, 2);
  assert.equal(p2Carton?.packSize, 1);

  // ลำดับ 3: ขายยกลัง = เลขตัวหลังของ pkg
  const p3 = parseMandatoryPackRule('ขายยกลัง', '45', 'โหล');
  assert.equal(p3?.status, 'enforced');
  assert.equal(p3?.sourceStep, 3);
  assert.equal(p3?.packSize, 45);

  // ลำดับ 4: ขายยกกล่อง = เลขตัวหลังของ pkg (เช่น "6 : 24" คือ 24)
  const p4 = parseMandatoryPackRule('ขายยกกล่อง', '6 : 24', 'ชุด');
  assert.equal(p4?.status, 'enforced');
  assert.equal(p4?.sourceStep, 4);
  assert.equal(p4?.packSize, 24);

  // ลำดับ 5: มัด/ห่อ/ถุง/ไม่แบ่ง ใช้ X เฉพาะ pkg "1 : X"
  const p5 = parseMandatoryPackRule('ไม่แบ่ง', '1 : 12', 'เส้น');
  assert.equal(p5?.status, 'enforced');
  assert.equal(p5?.sourceStep, 5);
  assert.equal(p5?.packSize, 12);
});

test('ขายยกกล่องลด N%: บังคับจำนวน + ใส่ส่วนลดอัตโนมัติ (ใช้กฎ B vs N และห้ามลดซ้อน)', () => {
  // pkg "1 : 12", B = 10%, N = 15% -> บังคับ 12 และเปลี่ยนจาก 10% เป็น 15%
  const packRule = parseMandatoryPackRule('ขายยกกล่องลด 15%', '1 : 12', 'อัน');
  assert.equal(packRule?.status, 'enforced');
  assert.equal(packRule?.packSize, 12);

  const initialQty = getInitialPromoPackQty('ขายยกกล่องลด 15%', '1 : 12', 'อัน');
  assert.equal(initialQty, 12);

  const item = makeItem({
    id: 'sb1',
    pkg: '1 : 12',
    unit: 'อัน',
    qty: initialQty,
    basePrice: 100,
    customPrice: 100,
    customDiscount: '10%',
    itemDiscVal: 0,
    note: 'ขายยกกล่องลด 15%',
  });
  const res = reconcilePromoItems([item], {});
  assert.equal(res.items[0].customDiscount, '15%');
  assert.equal(res.items[0].itemDiscVal, 0);
  assert.equal(res.tracking.sb1.appliedMode, 'replace');

  // กด/ประมวลผลซ้ำต้องไม่ลดซ้อน
  const res2 = reconcilePromoItems(res.items, res.tracking);
  assert.equal(res2.items[0].customDiscount, '15%');
  assert.equal(res2.items[0].itemDiscVal, 0);

  // N < B (B=30%, N=15%) -> คง 30%, ลดพิเศษ = 15
  const itemLower = makeItem({
    id: 'sb2',
    pkg: '6 : 24',
    unit: 'อัน',
    qty: 24,
    customDiscount: '30%',
    itemDiscVal: 0,
    note: 'ขายยกกล่องลด 15%',
  });
  const resLower = reconcilePromoItems([itemLower], {});
  assert.equal(resLower.items[0].customDiscount, '30%');
  assert.equal(resLower.items[0].itemDiscVal, 15);
  assert.equal(resLower.tracking.sb2.appliedMode, 'extra');
});

test('ปุ่ม + / -, ข้ามแถมและ "-", และตรวจใบเก่าก่อนบันทึกโดยไม่แก้จำนวนเอง', () => {
  assert.equal(stepQtyByPack(50, 50, 1), 100);
  assert.equal(stepQtyByPack(100, 50, -1), 50);
  assert.equal(stepQtyByPack(50, 50, -1), 50);
  assert.equal(stepQtyByPack(60, 50, 1), 100);
  assert.equal(stepQtyByPack(60, 50, -1), 50);
  assert.equal(isQtyMultipleOfPack(150, 50), true);
  assert.equal(isQtyMultipleOfPack(151, 50), false);

  const items: QuotationItem[] = [
    // บรรทัดปกติที่จำนวนไม่ตรง (ใบเก่า) -> ต้องเจอใน mismatch โดยไม่แก้ qty
    makeItem({ id: 'm1', note: 'ขายยกกล่อง 50 อัน', pkg: '1 : 50', unit: 'อัน', qty: 60, statusMode: 'normal' }),
    // บรรทัดแถม -> ข้าม
    makeItem({ id: 'm2', note: 'ขายยกกล่อง 50 อัน', pkg: '1 : 50', unit: 'อัน', qty: 1, statusMode: 'free' }),
    // บรรทัดสถานะ "-" -> ข้าม
    makeItem({ id: 'm3', note: 'ขายยกกล่อง 50 อัน', pkg: '1 : 50', unit: 'อัน', qty: 3, statusMode: 'dash' }),
    // บรรทัดปกติที่ครบแพ็ก -> ไม่เจอ
    makeItem({ id: 'm4', note: 'ขายยกกล่อง', pkg: '1 : 200', unit: 'ตัว', qty: 400, statusMode: 'normal' }),
  ];

  const mismatches = findMandatoryPackMismatches(items);
  assert.equal(mismatches.length, 1);
  assert.equal(mismatches[0].item.id, 'm1');
  assert.equal(mismatches[0].suggestedQty, 100);
  assert.equal(items[0].qty, 60);
});

// ---------------------------------------------------------------------------
// Unified Spec: Concurrent Multi-Promo & Multi-Tier Auto Stepping + Preview
// ---------------------------------------------------------------------------

test('หลายโปรในหมายเหตุเดียวใช้พร้อมกันได้ และนับเป้ายกลัง/ยกกล่องรวมจำนวนคิดเงิน + ของแถม', () => {
  // "11 แถม 1 ยกกล่องลด 15%" (pkg 1:24, B=10%)
  const item = makeItem({
    id: 'both-1',
    code: '01-01-1231',
    pkg: '1 : 24',
    unit: 'ตัว',
    qty: 11,
    basePrice: 100,
    customPrice: 100,
    customDiscount: '10%',
    itemDiscVal: 0,
    note: '11 แถม 1 ยกกล่องลด 15%',
  });

  // At billed qty=11 -> freebie added (1), counted=12 < 24, discount still 10%
  const r11 = reconcilePromoItems([item], {});
  assert.equal(r11.items.length, 2);
  assert.equal(r11.items[1].statusMode, 'free');
  assert.equal(r11.items[1].qty, 1);
  assert.equal(r11.items[0].customDiscount, '10%');

  // At billed qty=20 -> freebie=1, counted=21 (>= 80% of 24); adding 2 billed (22) yields 2 free -> 24, so shortQty=2!
  const ev20 = evaluatePromoForItem(item.note, item.pkg, item.unit, 20);
  assert.equal(ev20?.free?.earnedFreeQty, 1);
  assert.equal(ev20?.discount?.countedQty, 21);
  assert.equal(ev20?.discount?.isQualified, false);
  assert.equal(ev20?.discount?.isNear, true);
  assert.equal(ev20?.discount?.shortQty, 2);

  // At billed qty=22 -> freebie=2, counted=22+2=24 -> BOTH freebie (2) AND discount (15%) apply concurrently!
  const r22 = reconcilePromoItems([{ ...r11.items[0], qty: 22 }, r11.items[1]], r11.tracking);
  assert.equal(r22.items.length, 2);
  assert.equal(r22.items[1].qty, 2);
  assert.equal(r22.items[0].customDiscount, '15%');
  assert.equal(r22.items[0].itemDiscVal, 0);

  // Drop billed qty from 22 -> 11: keeps freebie (1), withdraws discount back to 10%
  const rBack11 = reconcilePromoItems([{ ...r22.items[0], qty: 11 }, r22.items[1]], r22.tracking);
  assert.equal(rBack11.items.length, 2);
  assert.equal(rBack11.items[1].qty, 1);
  assert.equal(rBack11.items[0].customDiscount, '10%');
  assert.equal(rBack11.notices[0]?.kind, 'discount_removed');

  // Reopen saved quote with both active (22 + 2 = 24) -> must NOT duplicate free row or re-discount
  const catalog = [makeProduct({ code: '01-01-1231', discount: '10%', note: '11 แถม 1 ยกกล่องลด 15%', pkg: '1 : 24', unit: 'ตัว' })];
  const rReopen = reconcilePromoItems(
    [
      makeItem({ id: 'saved-m', code: '01-01-1231', pkg: '1 : 24', unit: 'ตัว', qty: 22, customDiscount: '15%', itemDiscVal: 0, note: '11 แถม 1 ยกกล่องลด 15%' }),
      makeItem({ id: 'saved-f', code: '01-01-1231', statusMode: 'free', qty: 2, includeCash: false }),
    ],
    {},
    { catalogProducts: catalog }
  );
  assert.equal(rReopen.changed, false);
  assert.equal(rReopen.items.length, 2);
});

test('หลายขั้นราคา "6ชุดลด40%ยกลังลด45%" และ "6ชุดลด25%ยกลังตาม5%" ปรับอัตโนมัติตามจำนวนและถอยคืนได้', () => {
  // Case A: "6ชุดลด40%ยกลังลด45%" (pkg 6:24, unit ชุด, B=30%)
  const itemA = makeItem({
    id: 'mt-a',
    code: '28-10-1701',
    pkg: '6 : 24',
    unit: 'ชุด',
    qty: 5,
    basePrice: 195,
    customPrice: 195,
    customDiscount: '30%',
    itemDiscVal: 0,
    note: '6ชุดลด40%ยกลังลด45%',
  });

  // qty=5 -> near tier 1 (83%), still 30%
  const evA5 = evaluatePromoForItem(itemA.note, itemA.pkg, itemA.unit, 5);
  assert.equal(evA5?.discount?.isNear, true);
  assert.equal(evA5?.discount?.shortQty, 1);
  assert.equal(evA5?.discount?.rule.label, '6 ชุด ลด 40%');

  // qty=6 -> tier 1: 40%
  const rA6 = reconcilePromoItems([{ ...itemA, qty: 6 }], {});
  assert.equal(rA6.items[0].customDiscount, '40%');
  assert.equal(rA6.items[0].itemDiscVal, 0);

  // qty=20 -> tier 1 active + near tier 2 (20 >= 80% of 24)
  const evA20 = evaluatePromoForItem(itemA.note, itemA.pkg, itemA.unit, 20);
  assert.equal(evA20?.discount?.isQualified, true);
  assert.equal(evA20?.discount?.rule.discountPercent, 40);
  assert.equal(evA20?.discount?.isNearNextTier, true);
  assert.equal(evA20?.discount?.nextShortQty, 4);
  assert.equal(evA20?.discount?.nextRule?.label, 'ยกลังลด 45%');

  // qty=24 -> tier 2: 45%
  const rA24 = reconcilePromoItems([{ ...rA6.items[0], qty: 24 }], rA6.tracking);
  assert.equal(rA24.items[0].customDiscount, '45%');
  assert.equal(rA24.items[0].itemDiscVal, 0);
  assert.equal(rA24.tracking['mt-a'].originalCustomDiscount, '30%');

  // step down 24 -> 10 -> reverts to tier 1 (40%)
  const rA10 = reconcilePromoItems([{ ...rA24.items[0], qty: 10 }], rA24.tracking);
  assert.equal(rA10.items[0].customDiscount, '40%');
  assert.equal(rA10.items[0].itemDiscVal, 0);

  // drop below tier 1 (10 -> 5) -> reverts to original B (30%) + notice
  const rA5 = reconcilePromoItems([{ ...rA10.items[0], qty: 5 }], rA10.tracking);
  assert.equal(rA5.items[0].customDiscount, '30%');
  assert.equal(rA5.items[0].itemDiscVal, 0);
  assert.equal(rA5.notices[0]?.kind, 'discount_removed');

  // Case B: "6ชุดลด25%ยกลังตาม5%" (pkg 6:24, unit ชุด, B=10%)
  const itemB = makeItem({
    id: 'mt-b',
    code: '28-10-1786',
    pkg: '6 : 24',
    unit: 'ชุด',
    qty: 6,
    basePrice: 225,
    customPrice: 225,
    customDiscount: '10%',
    itemDiscVal: 0,
    note: '6ชุดลด25%ยกลังตาม5%',
  });

  // qty=6 -> tier 1: customDiscount='25%', itemDiscVal=0
  const rB6 = reconcilePromoItems([itemB], {});
  assert.equal(rB6.items[0].customDiscount, '25%');
  assert.equal(rB6.items[0].itemDiscVal, 0);

  // qty=24 -> tier 2: customDiscount='25%', itemDiscVal=5 ("ตาม 5%")
  const rB24 = reconcilePromoItems([{ ...rB6.items[0], qty: 24 }], rB6.tracking);
  assert.equal(rB24.items[0].customDiscount, '25%');
  assert.equal(rB24.items[0].itemDiscVal, 5);
  assert.equal(rB24.tracking['mt-b'].appliedPromoBadgeTh, 'เปลี่ยนจาก 10% เป็น 25% + ตาม 5%');

  // Reopen saved quote at 24 -> adopts without double-discounting
  const catalogB = [makeProduct({ code: '28-10-1786', discount: '10%', note: '6ชุดลด25%ยกลังตาม5%', pkg: '6 : 24', unit: 'ชุด' })];
  const rBReopen = reconcilePromoItems(
    [makeItem({ id: 'saved-b', code: '28-10-1786', pkg: '6 : 24', unit: 'ชุด', qty: 24, customDiscount: '25%', itemDiscVal: 5, note: '6ชุดลด25%ยกลังตาม5%' })],
    {},
    { catalogProducts: catalogB }
  );
  assert.equal(rBReopen.changed, false);
  assert.equal(rBReopen.tracking['saved-b'].originalCustomDiscount, '10%');

  // Step down 24 -> 6 on Case B -> drops "ตาม 5%", keeps 25%
  const rBDown6 = reconcilePromoItems([{ ...rBReopen.items[0], qty: 6 }], rBReopen.tracking, { catalogProducts: catalogB });
  assert.equal(rBDown6.items[0].customDiscount, '25%');
  assert.equal(rBDown6.items[0].itemDiscVal, 0);

  // Drop 6 -> 4 -> restores original 10%
  const rBDown4 = reconcilePromoItems([{ ...rBDown6.items[0], qty: 4 }], rBDown6.tracking, { catalogProducts: catalogB });
  assert.equal(rBDown4.items[0].customDiscount, '10%');
  assert.equal(rBDown4.items[0].itemDiscVal, 0);

  // Direct strategy helper check
  const tiersB = parsePromoNote('6ชุดลด25%ยกลังตาม5%', '6 : 24', 'ชุด')!.discountTiers;
  const stratFollow = resolveTieredPercentStrategy('10%', tiersB[1], tiersB[0]);
  assert.equal(stratFollow.action, 'replace');
  if (stratFollow.action === 'replace') {
    assert.equal(stratFollow.targetCustomDiscount, '25%');
    assert.equal(stratFollow.targetItemDiscVal, 5);
  }
});

test('inspectNoteInterpretation แสดงผลอ่านหมายเหตุสำหรับหน้าแก้ไขสินค้าครบทุกประเภท', () => {
  const emptyPrev = inspectNoteInterpretation('-', '1 : 60', 'โหล', 'net');
  assert.equal(emptyPrev.tone, 'empty');
  assert.equal(emptyPrev.category, 'empty');

  const multiTierPrev = inspectNoteInterpretation('6ชุดลด25%ยกลังตาม5%', '6 : 24', 'ชุด', '10%');
  assert.equal(multiTierPrev.tone, 'ok');
  assert.equal(multiTierPrev.category, 'promo');
  assert.ok(multiTierPrev.detailsTh.some((d) => d.includes('2 ขั้น')));

  const concurrentPrev = inspectNoteInterpretation('11 แถม 1 ยกกล่องลด 15%', '1 : 24', 'ตัว', '10%');
  assert.equal(concurrentPrev.tone, 'ok');
  assert.ok(concurrentPrev.headlineTh.includes('พร้อมกัน'));

  const packPrev = inspectNoteInterpretation('ขายยกกล่อง 50 อัน', '1 : 50', 'อัน', 'net');
  assert.equal(packPrev.tone, 'ok');
  assert.equal(packPrev.category, 'pack');

  const warnPrev = inspectNoteInterpretation('ขายยกมัด', '1', 'เส้น', 'net');
  assert.equal(warnPrev.tone, 'warning');
  assert.equal(warnPrev.category, 'pack_warning');

  const boxRatioPrev = inspectNoteInterpretation('ยกกล่องลด 5%', '6 : 24', 'ตัว', 'net');
  assert.equal(boxRatioPrev.tone, 'textOnly');
  assert.equal(boxRatioPrev.category, 'text_only');

  const bahtBasePrev = inspectNoteInterpretation('ยกลังลด 5%', '1 : 60', 'โหล', '100 บาท');
  assert.equal(bahtBasePrev.tone, 'textOnly');

  const genPrev = inspectNoteInterpretation('ของหมด', '1', 'อัน', 'net');
  assert.equal(genPrev.tone, 'general');
  assert.equal(genPrev.category, 'general');
});

test('นับยกลังรวมของแถม (ราคา 18 ลด 30% เงินสด 3% ลัง 36 หมายเหตุ "11 แถม 1 ยกลังลด 5%")', () => {
  const baseItem = makeItem({
    id: 'carton-free-1',
    code: '01-03-1256',
    pkg: '1 : 36',
    unit: 'ตัว',
    qty: 32,
    basePrice: 18,
    customPrice: 18,
    customDiscount: '30%',
    itemDiscVal: 0,
    includeCash: true,
    cashPercent: '3%',
    note: '11 แถม 1 ยกลังลด 5%',
  });

  // 1) qty=32: แถม 2 รวม 34 (< 36), ไม่ลดพิเศษ, ขาดอีก 1 ตัว (เพราะเพิ่ม 1 เป็น 33 จะแถมเพิ่มเป็น 3 รวม 36)
  const r32 = reconcilePromoItems([baseItem], {});
  assert.equal(r32.items.length, 2);
  assert.equal(r32.items[1].statusMode, 'free');
  assert.equal(r32.items[1].qty, 2);
  assert.equal(r32.items[0].customDiscount, '30%');
  assert.equal(r32.items[0].itemDiscVal, 0);

  const ev32 = evaluatePromoForItem(baseItem.note, baseItem.pkg, baseItem.unit, 32);
  assert.equal(ev32?.free?.earnedFreeQty, 2);
  assert.equal(ev32?.discount?.freeQtyCounted, 2);
  assert.equal(ev32?.discount?.countedQty, 34);
  assert.equal(ev32?.discount?.isQualified, false);
  assert.equal(ev32?.discount?.isNear, true);
  assert.equal(ev32?.discount?.shortQty, 1);

  // 2) qty=33: แถม 3 รวม 36 -> ใส่ลดพิเศษ 5% ทันที, คงส่วนลด 30% ไม่ลดซ้อน, ยอดสุทธิ = 383.16
  const r33 = reconcilePromoItems([{ ...r32.items[0], qty: 33 }, r32.items[1]], r32.tracking);
  assert.equal(r33.items.length, 2);
  assert.equal(r33.items[1].qty, 3);
  assert.equal(r33.items[0].customDiscount, '30%');
  assert.equal(r33.items[0].itemDiscVal, 5);
  assert.equal(calculateQuotationTotals(r33.items, false).subtotal, 383.16);
  assert.equal(Math.round(calculateQuotationLine(r33.items[0]).lineTotal * 100) / 100, 383.16);

  const ev33 = evaluatePromoForItem(baseItem.note, baseItem.pkg, baseItem.unit, 33);
  assert.equal(ev33?.discount?.countedQty, 36);
  assert.equal(ev33?.discount?.isQualified, true);

  // Re-run reconcile / reopen saved quote at 33 -> must NOT double-discount or duplicate free row
  const catalog = [
    makeProduct({
      code: '01-03-1256',
      price: 18,
      discount: '30%',
      cashPercent: '3%',
      pkg: '1 : 36',
      unit: 'ตัว',
      note: '11 แถม 1 ยกลังลด 5%',
    }),
  ];
  const r33Again = reconcilePromoItems(r33.items, r33.tracking, { catalogProducts: catalog });
  assert.equal(r33Again.changed, false);
  assert.equal(r33Again.items[0].itemDiscVal, 5);

  // 3) แก้จาก 33 เป็น 32: แถมเหลือ 2 รวม 34 -> ลดพิเศษกลับเป็น 0
  const rBack32 = reconcilePromoItems([{ ...r33.items[0], qty: 32 }, r33.items[1]], r33.tracking);
  assert.equal(rBack32.items.length, 2);
  assert.equal(rBack32.items[1].qty, 2);
  assert.equal(rBack32.items[0].customDiscount, '30%');
  assert.equal(rBack32.items[0].itemDiscVal, 0);
  assert.equal(rBack32.notices[0]?.kind, 'discount_removed');

  // 4) ลบบรรทัดแถมที่ 33 -> นับเฉพาะจำนวนที่เหลือจริง (33 < 36) และลดพิเศษกลับเป็น 0
  const rDeletedFreeAt33 = reconcilePromoItems(
    [r33.items[0]],
    {
      ...r33.tracking,
      [r33.items[0].id]: {
        ...r33.tracking[r33.items[0].id],
        dismissedFreeAtQty: 33,
      },
    }
  );
  assert.equal(rDeletedFreeAt33.items.length, 1);
  assert.equal(rDeletedFreeAt33.items[0].customDiscount, '30%');
  assert.equal(rDeletedFreeAt33.items[0].itemDiscVal, 0);

  const evDeletedFreeAt33 = evaluatePromoForItem(baseItem.note, baseItem.pkg, baseItem.unit, 33, {
    actualFreeQty: 0,
    freeDismissed: true,
  });
  assert.equal(evDeletedFreeAt33?.discount?.countedQty, 33);
  assert.equal(evDeletedFreeAt33?.discount?.isQualified, false);
  assert.equal(evDeletedFreeAt33?.discount?.shortQty, 3);
});

test('โปรแถมหลายขั้น "10 แถม 3, 60 แถม 20" คำนวณตามเสต็ปอัตโนมัติ (60→20, 120→40, 130→43)', () => {
  const variants = [
    '10 แถม 3, 60 แถม 20',
    '10แถม3 60แถม20',
    '10 แถม 3 / 60 แถม 20',
    '10 แถม 3 ยกลังแถม 20',
  ];

  for (const note of variants) {
    const parsed = parsePromoNote(note, '1 : 60', 'กล่อง');
    assert.ok(parsed?.freeRule, `expected freeRule for "${note}"`);
    assert.deepEqual(
      parsed!.freeRule!.tiers?.map(({ buyQty, freeQty }) => ({ buyQty, freeQty })),
      [
        { buyQty: 10, freeQty: 3 },
        { buyQty: 60, freeQty: 20 },
      ],
      `unexpected tiers for "${note}"`
    );

    const expectedPairs: Array<[number, number]> = [
      [9, 0],
      [10, 3],
      [20, 6],
      [50, 15],
      [59, 15],
      [60, 20],
      [70, 23],
      [80, 26],
      [110, 35],
      [120, 40],
      [130, 43],
      [180, 60],
    ];
    for (const [qty, expectedFree] of expectedPairs) {
      const ev = evaluatePromoForItem(note, '1 : 60', 'กล่อง', qty);
      assert.equal(
        ev?.free?.earnedFreeQty,
        expectedFree,
        `note="${note}" qty=${qty}: expected ${expectedFree} free, got ${ev?.free?.earnedFreeQty}`
      );
    }
  }

  // Near-next-tier hints: 50 → 60 (+5 free -> total 20), 110 → 120 (+5 free -> total 40), 18 → 20 (+3 free -> total 6)
  const ev50 = evaluatePromoForItem('10 แถม 3, 60 แถม 20', '1 : 60', 'กล่อง', 50);
  assert.equal(ev50?.free?.isNearNext, true);
  assert.equal(ev50?.free?.shortQty, 10);
  assert.equal(ev50?.free?.nextFreeQty, 5);
  assert.equal(ev50?.free?.totalIfToppedUp, 20);

  const ev110 = evaluatePromoForItem('10 แถม 3, 60 แถม 20', '1 : 60', 'กล่อง', 110);
  assert.equal(ev110?.free?.isNearNext, true);
  assert.equal(ev110?.free?.shortQty, 10);
  assert.equal(ev110?.free?.nextFreeQty, 5);
  assert.equal(ev110?.free?.totalIfToppedUp, 40);

  const ev18 = evaluatePromoForItem('10 แถม 3, 60 แถม 20', '1 : 60', 'กล่อง', 18);
  assert.equal(ev18?.free?.isNearNext, true);
  assert.equal(ev18?.free?.shortQty, 2);
  assert.equal(ev18?.free?.nextFreeQty, 3);
  assert.equal(ev18?.free?.totalIfToppedUp, 6);

  // reconcilePromoItems lifecycle: 10→3, 60→20, 120→40, back to 50→15, drop to 5→removed
  const r10 = reconcilePromoItems([makeItem({ id: 'tf-1', note: '10 แถม 3, 60 แถม 20', pkg: '1 : 60', unit: 'กล่อง', qty: 10 })], {});
  assert.equal(r10.items.length, 2);
  assert.equal(r10.items[1].statusMode, 'free');
  assert.equal(r10.items[1].qty, 3);

  const r60 = reconcilePromoItems([{ ...r10.items[0], qty: 60 }, r10.items[1]], r10.tracking);
  assert.equal(r60.items[1].qty, 20);

  const r120 = reconcilePromoItems([{ ...r60.items[0], qty: 120 }, r60.items[1]], r60.tracking);
  assert.equal(r120.items[1].qty, 40);

  const r50 = reconcilePromoItems([{ ...r120.items[0], qty: 50 }, r120.items[1]], r120.tracking);
  assert.equal(r50.items[1].qty, 15);

  const r5 = reconcilePromoItems([{ ...r50.items[0], qty: 5 }, r50.items[1]], r50.tracking);
  assert.equal(r5.items.length, 1);
  assert.equal(r5.notices[0]?.kind, 'free_removed');

  // Note preview mentions stepped tiers
  const preview = inspectNoteInterpretation('10 แถม 3, 60 แถม 20', '1 : 60', 'กล่อง', 'net');
  assert.equal(preview.tone, 'ok');
  assert.ok(preview.detailsTh.some((d) => d.includes('60 → แถม 20') && d.includes('120 → แถม 40')));

  // Single-tier regression check: "10 แถม 3" alone must still yield 60 → 18
  const singleEv60 = evaluatePromoForItem('10 แถม 3', '1 : 60', 'กล่อง', 60);
  assert.equal(singleEv60?.free?.earnedFreeQty, 18);
});




