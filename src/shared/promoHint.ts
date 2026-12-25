import { calculateQuotationLine } from './quotationMath.ts';
import type { Product, QuotationItem } from './types.ts';

export type PromoRuleKind = 'free' | 'discount' | 'both' | 'textOnly';
export type PromoChoice = 'free' | 'discount';
export type PromoDiscountKind = 'percent' | 'unitBaht';
export type PromoDiscountModifier = 'auto' | 'add' | 'replace';
export type PromoAppliedMode = 'extra' | 'replace' | 'unitPrice';

export interface PkgInfo {
  isRatio: boolean;
  first: number | null;
  last: number | null;
  isUnitOne: boolean;
}

export interface PromoDiscountRule {
  discountType: PromoDiscountKind;
  targetQty: number;
  discountPercent: number;
  amountPerUnit: number;
  modifier: PromoDiscountModifier;
  /** True when clause uses "ตาม N%" (stacks on top of preceding tier's discount). */
  isFollowExtra?: boolean;
  label: string;
  sourceKind: 'carton' | 'pack' | 'unit';
}

export interface PromoFreeTier {
  buyQty: number;
  freeQty: number;
  label: string;
}

export interface PromoFreeRule {
  buyQty: number;
  freeQty: number;
  label: string;
  /** Ordered ascending by buyQty when multiple freebie steps are defined (e.g., 10->3, 60->20). */
  tiers?: PromoFreeTier[];
}

export interface ParsedPromo {
  rawNote: string;
  kind: PromoRuleKind;
  freeRule: PromoFreeRule | null;
  discountRule: PromoDiscountRule | null;
  /** Ordered ascending by targetQty; contains 1 rule for single-tier or >=2 rules for multi-tier. */
  discountTiers: PromoDiscountRule[];
  textOnlyReason: string | null;
  /** Optional extra note text when one rule parsed cleanly and another clause was text-only. */
  extraTextNote: string | null;
}

export interface FreePromoProgress {
  rule: PromoFreeRule;
  earnedFreeQty: number;
  remainderQty: number;
  isQualified: boolean;
  isNearNext: boolean;
  shortQty: number;
  nextFreeQty: number;
  totalIfToppedUp: number;
}

export interface DiscountPromoProgress {
  rule: PromoDiscountRule;
  isQualified: boolean;
  isNear: boolean;
  shortQty: number;
  /** Total quantity used when checking discount tier targets (billed qty + actual free qty). */
  countedQty: number;
  /** Freebie quantity included in `countedQty`. */
  freeQtyCounted: number;
  /** Index of highest qualified tier in `allTiers` (-1 if none qualified yet). */
  activeTierIndex: number;
  /** All parsed discount tiers ordered ascending by `targetQty`. */
  allTiers: PromoDiscountRule[];
  /** Preceding non-follow tier rule when active tier has `isFollowExtra`. */
  baseTierRule: PromoDiscountRule | null;
  /** Next higher tier above currently active tier (if any). */
  nextRule: PromoDiscountRule | null;
  /** True when `countedQty` is >= 80% of `nextRule.targetQty` while below `nextRule.targetQty`. */
  isNearNextTier: boolean;
  nextShortQty: number;
}

export interface PromoEvaluation {
  parsed: ParsedPromo;
  free: FreePromoProgress | null;
  discount: DiscountPromoProgress | null;
}

export interface BaseDiscountInfo {
  isAmount: boolean;
  isNetOrZero: boolean;
  percent: number | null;
  displayLabel: string;
}

export type PercentDiscountStrategy =
  | {
      action: 'extra' | 'replace';
      targetCustomDiscount: string;
      targetItemDiscVal: number;
      badgeTh: string;
      badgeEn: string;
    }
  | {
      action: 'equal';
      messageTh: string;
      messageEn: string;
    }
  | {
      action: 'textOnly';
      reason: 'base-is-amount' | 'base-unparseable';
    };

export interface UnitBahtProjection {
  originalPrice: number;
  newPrice: number;
  beforeTotalAtTarget: number;
  afterTotalAtTarget: number;
}

export interface PromoItemTracking {
  choice?: PromoChoice;
  appliedMode?: PromoAppliedMode | null;
  appliedDiscountPct?: number | null;
  appliedCustomDiscount?: string | null;
  appliedUnitPrice?: number | null;
  appliedDiscountLabel?: string | null;
  appliedPromoBadgeTh?: string | null;
  appliedPromoBadgeEn?: string | null;
  originalCustomDiscount?: string | null;
  originalItemDiscVal?: number | null;
  originalPrice?: number | null;
  manualPriceTouched?: boolean;
  dismissedDiscountAtQty?: number | null;
  dismissedFreeAtQty?: number | null;
}

export interface PromoNotice {
  id: string;
  kind: 'free_removed' | 'discount_removed' | 'pack_adjusted';
  messageTh: string;
  messageEn: string;
}

export type MandatoryPackStatus = 'enforced' | 'warning';
export type MandatoryPackContainerWord = 'ลัง' | 'กล่อง' | 'มัด' | 'ห่อ' | 'ถุง';
export type MandatoryPackWarningReason =
  | 'unit-mismatch'
  | 'cannot-determine-pkg'
  | 'requires-1-ratio-pkg';

export interface MandatoryPackRule {
  status: MandatoryPackStatus;
  triggerPhrase: string;
  containerWord: MandatoryPackContainerWord | null;
  packSize: number | null;
  sourceStep: 1 | 2 | 3 | 4 | 5 | 6;
  badgeTh: string;
  badgeEn: string;
  warningTh: string | null;
  warningEn: string | null;
  warningReason: MandatoryPackWarningReason | null;
}

export const PROMO_FREE_ID_PREFIX = 'promo-free::';
export const PROMO_NEAR_RATIO = 0.8;
const EPS = 1e-9;

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function normalizeUnit(unit: string | undefined | null): string {
  return String(unit ?? '')
    .replace(/\u00a0/g, ' ')
    .trim()
    .toLowerCase();
}

export function formatPromoNumCompact(n: number): string {
  const r = round2(n);
  return Number.isInteger(r) ? String(r) : String(r);
}

export function formatPromoPrice2(n: number): string {
  const r = round2(Math.max(0, Number.isFinite(n) ? n : 0));
  return r.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function normalizeCodeKey(code: string | undefined | null): string {
  return String(code ?? '')
    .replace(/\u00a0/g, ' ')
    .trim()
    .toUpperCase();
}

export function buildPromoFreeRowId(mainItemId: string): string {
  return `${PROMO_FREE_ID_PREFIX}${mainItemId}`;
}

export function isAutoPromoFreeRowId(id: string): boolean {
  return String(id || '').startsWith(PROMO_FREE_ID_PREFIX);
}

export function getPromoFreeParentId(id: string): string | null {
  if (!isAutoPromoFreeRowId(id)) return null;
  return String(id).slice(PROMO_FREE_ID_PREFIX.length) || null;
}

export function parsePkgInfo(pkg: string | undefined | null): PkgInfo {
  const raw = String(pkg ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/,/g, '')
    .trim();

  const ratioMatch = raw.match(/^(\d+(?:\.\d+)?)\s*[:/xX×]\s*(\d+(?:\.\d+)?)$/);
  if (ratioMatch) {
    const first = Number(ratioMatch[1]);
    const last = Number(ratioMatch[2]);
    if (Number.isFinite(first) && Number.isFinite(last) && first > 0 && last > 0) {
      return {
        isRatio: true,
        first,
        last,
        isUnitOne: Math.abs(first - 1) < EPS,
      };
    }
  }

  const singleMatch = raw.match(/^(\d+(?:\.\d+)?)$/);
  if (singleMatch) {
    const n = Number(singleMatch[1]);
    if (Number.isFinite(n) && n > 0) {
      return {
        isRatio: false,
        first: null,
        last: n,
        isUnitOne: false,
      };
    }
  }

  return {
    isRatio: false,
    first: null,
    last: null,
    isUnitOne: false,
  };
}

/**
 * Inspect the base `customDiscount` field of a quotation item.
 * Mirrors `quotationMath.ts` amount-vs-percent detection without altering `quotationMath.ts`.
 */
export function parseBaseDiscountInfo(rawDisc: string | undefined | null): BaseDiscountInfo {
  const raw = String(rawDisc ?? '')
    .replace(/\s*\(แถม\)\s*/g, '')
    .replace(/\u00a0/g, ' ')
    .trim();

  if (!raw) {
    return {
      isAmount: false,
      isNetOrZero: true,
      percent: 0,
      displayLabel: '0%',
    };
  }

  const lower = raw.toLowerCase();
  if (lower === 'net' || raw === '-') {
    return {
      isAmount: false,
      isNetOrZero: true,
      percent: 0,
      displayLabel: lower === 'net' ? 'net' : '-',
    };
  }

  const cleaned = raw.replace(/,/g, '').trim();
  const parsedNum = parseFloat(cleaned.replace(/[^0-9.-]/g, ''));
  const hasCurrency = raw.includes('บาท') || raw.includes('฿');
  const hasPct = raw.includes('%');

  if (hasCurrency || (!hasPct && Number.isFinite(parsedNum) && parsedNum > 100)) {
    return {
      isAmount: true,
      isNetOrZero: false,
      percent: null,
      displayLabel: raw,
    };
  }

  if (/^-?\d+(?:\.\d+)?%?$/.test(cleaned) && Number.isFinite(parsedNum)) {
    const clamped = Math.max(0, parsedNum);
    return {
      isAmount: false,
      isNetOrZero: Math.abs(clamped) < EPS,
      percent: clamped,
      displayLabel: `${formatPromoNumCompact(clamped)}%`,
    };
  }

  return {
    isAmount: false,
    isNetOrZero: false,
    percent: null,
    displayLabel: raw,
  };
}

export function resolvePercentDiscountStrategy(
  baseDiscountText: string | undefined | null,
  rule: PromoDiscountRule
): PercentDiscountStrategy {
  const base = parseBaseDiscountInfo(baseDiscountText);
  if (base.isAmount) {
    return { action: 'textOnly', reason: 'base-is-amount' };
  }
  if (base.percent === null) {
    return { action: 'textOnly', reason: 'base-unparseable' };
  }

  const B = base.percent;
  const N = rule.discountPercent;
  const nStr = `${formatPromoNumCompact(N)}%`;
  const preservedBase = String(baseDiscountText ?? '').trim() || '0%';

  if (rule.modifier === 'add') {
    return {
      action: 'extra',
      targetCustomDiscount: preservedBase,
      targetItemDiscVal: N,
      badgeTh: `ลดเพิ่ม ${formatPromoNumCompact(N)}%`,
      badgeEn: `+${formatPromoNumCompact(N)}% extra`,
    };
  }

  if (rule.modifier === 'replace') {
    return {
      action: 'replace',
      targetCustomDiscount: nStr,
      targetItemDiscVal: 0,
      badgeTh: `เปลี่ยนจาก ${base.displayLabel} เป็น ${nStr}`,
      badgeEn: `Changed ${base.displayLabel} → ${nStr}`,
    };
  }

  // modifier === 'auto'
  if (base.isNetOrZero || N < B - EPS) {
    return {
      action: 'extra',
      targetCustomDiscount: preservedBase,
      targetItemDiscVal: N,
      badgeTh: `ลดเพิ่ม ${formatPromoNumCompact(N)}%`,
      badgeEn: `+${formatPromoNumCompact(N)}% extra`,
    };
  }

  if (N > B + EPS) {
    return {
      action: 'replace',
      targetCustomDiscount: nStr,
      targetItemDiscVal: 0,
      badgeTh: `เปลี่ยนจาก ${base.displayLabel} เป็น ${nStr}`,
      badgeEn: `Changed ${base.displayLabel} → ${nStr}`,
    };
  }

  return {
    action: 'equal',
    messageTh: `หมายเหตุโปร ${rule.label} เท่ากับส่วนลดเดิม (${base.displayLabel}) — คงส่วนลดเดิมไว้`,
    messageEn: `Promo ${rule.label} equals existing discount (${base.displayLabel}) — kept current discount`,
  };
}

/**
 * Resolve strategy for single-tier or multi-tier percent discounts (including "ตาม N%" stacking
 * on top of a previous tier's discount).
 */
export function resolveTieredPercentStrategy(
  baseDiscountText: string | undefined | null,
  activeRule: PromoDiscountRule,
  baseTierRule?: PromoDiscountRule | null
): PercentDiscountStrategy {
  const base = parseBaseDiscountInfo(baseDiscountText);
  if (base.isAmount) {
    return { action: 'textOnly', reason: 'base-is-amount' };
  }
  if (base.percent === null) {
    return { action: 'textOnly', reason: 'base-unparseable' };
  }

  if (!activeRule.isFollowExtra || !baseTierRule) {
    return resolvePercentDiscountStrategy(baseDiscountText, activeRule);
  }

  // Multi-tier "ตาม N%" stacks on top of the preceding tier's discount
  const followPct = activeRule.discountPercent;
  const followStr = `${formatPromoNumCompact(followPct)}%`;
  const prevStrat = resolvePercentDiscountStrategy(baseDiscountText, baseTierRule);
  if (prevStrat.action === 'textOnly') return prevStrat;

  if (prevStrat.action === 'replace') {
    const tier1Str = prevStrat.targetCustomDiscount;
    return {
      action: 'replace',
      targetCustomDiscount: tier1Str,
      targetItemDiscVal: followPct,
      badgeTh: `เปลี่ยนจาก ${base.displayLabel} เป็น ${tier1Str} + ตาม ${followStr}`,
      badgeEn: `Changed ${base.displayLabel} → ${tier1Str} + ${followStr} extra`,
    };
  }

  if (prevStrat.action === 'equal') {
    const preservedBase = String(baseDiscountText ?? '').trim() || '0%';
    return {
      action: 'extra',
      targetCustomDiscount: preservedBase,
      targetItemDiscVal: followPct,
      badgeTh: `คง ${base.displayLabel} + ตาม ${followStr}`,
      badgeEn: `Keep ${base.displayLabel} + ${followStr} extra`,
    };
  }

  // prevStrat.action === 'extra'
  if (base.isNetOrZero) {
    const tier1Str = `${formatPromoNumCompact(baseTierRule.discountPercent)}%`;
    return {
      action: 'replace',
      targetCustomDiscount: tier1Str,
      targetItemDiscVal: followPct,
      badgeTh: `ลด ${tier1Str} + ตาม ${followStr}`,
      badgeEn: `${tier1Str} + ${followStr} extra`,
    };
  }

  // Base B > baseTierRule.discountPercent -> keep B and apply larger extra
  const preservedBase = String(baseDiscountText ?? '').trim() || '0%';
  return {
    action: 'extra',
    targetCustomDiscount: preservedBase,
    targetItemDiscVal: followPct,
    badgeTh: `ลดเพิ่มตาม ${followStr}`,
    badgeEn: `+${followStr} extra`,
  };
}

export function computeUnitBahtProjection(
  item: QuotationItem,
  rule: PromoDiscountRule,
  originalPriceOverride?: number | null
): UnitBahtProjection {
  const baseUnitPrice =
    originalPriceOverride !== undefined && originalPriceOverride !== null
      ? Math.max(0, round2(originalPriceOverride))
      : Math.max(0, round2(Number.isFinite(item.customPrice) ? item.customPrice : item.basePrice));
  const newPrice = Math.max(0, round2(baseUnitPrice - rule.amountPerUnit));
  const targetQty = Math.max(1, rule.targetQty);

  const beforeAtTarget = round2(
    calculateQuotationLine({
      ...item,
      qty: targetQty,
      customPrice: baseUnitPrice,
      statusMode: 'normal',
    }).lineTotal
  );
  const afterAtTarget = round2(
    calculateQuotationLine({
      ...item,
      qty: targetQty,
      customPrice: newPrice,
      statusMode: 'normal',
    }).lineTotal
  );

  return {
    originalPrice: baseUnitPrice,
    newPrice,
    beforeTotalAtTarget: beforeAtTarget,
    afterTotalAtTarget: afterAtTarget,
  };
}

export function buildUnitBahtBadge(
  rule: PromoDiscountRule,
  originalPrice: number
): { th: string; en: string } {
  const amtStr = formatPromoNumCompact(rule.amountPerUnit);
  const fromStr = formatPromoPrice2(originalPrice);
  return {
    th: `ยกลังลด ${amtStr} บาท (จาก ${fromStr})`,
    en: `Carton -${amtStr} THB (from ${fromStr})`,
  };
}

export interface PromoParseOptions {
  // Cleaned of experimental options
}

/**
 * Parse Thai promotion note together with `pkg` and `unit`.
 * Returns `null` when the note does not describe any promotion (e.g., empty, "-", or unrelated text).
 */
export function parsePromoNote(
  note: string | undefined | null,
  pkg: string | undefined | null,
  unit: string | undefined | null,
  _options?: PromoParseOptions
): ParsedPromo | null {
  const rawNote = String(note ?? '')
    .replace(/\u00a0/g, ' ')
    .trim();
  if (!rawNote || rawNote === '-') return null;

  // Quick exit if note doesn't mention discount or freebie keywords
  // (exclude "สไลด์" which contains the substring "ลด" followed by "์")
  const keywordProbe = rawNote.replace(/สไลด์/g, '');
  if (!/(ลด(?!์)|แถม)/.test(keywordProbe)) return null;

  const pkgInfo = parsePkgInfo(pkg);
  const normUnit = normalizeUnit(unit);
  const hasRatioCartonPkg = pkgInfo.isRatio && pkgInfo.last !== null && pkgInfo.last > 1;
  const resolvedCartonBoxes = hasRatioCartonPkg ? pkgInfo.last! : null;
  const hasCartonTarget = resolvedCartonBoxes !== null && hasRatioCartonPkg;

  // 1) Try parsing single- or multi-step freebie rules:
  //    e.g. "10 แถม 3", "10 แถม 3, 60 แถม 20", "10แถม3 / 60แถม20", "10 แถม 3 ยกลังแถม 20"
  let freeRule: PromoFreeRule | null = null;
  let remainingAfterFree = rawNote;
  const parsedFreeTiers: PromoFreeTier[] = [];
  const consumedFreeSpans: string[] = [];

  const freeNumericRe = /(?:ขาย\s*)?(\d+(?:\.\d+)?)\s*แถม\s*(\d+(?:\.\d+)?)/g;
  let fm: RegExpExecArray | null;
  while ((fm = freeNumericRe.exec(rawNote)) !== null) {
    const buyQty = Number(fm[1]);
    const freeQty = Number(fm[2]);
    if (Number.isFinite(buyQty) && Number.isFinite(freeQty) && buyQty > 0 && freeQty > 0) {
      parsedFreeTiers.push({
        buyQty,
        freeQty,
        label: `${formatPromoNumCompact(buyQty)} แถม ${formatPromoNumCompact(freeQty)}`,
      });
      consumedFreeSpans.push(fm[0]);
    }
  }

  // Also support carton shorthand like "ยกลังแถม 20" when carton qty is known from pkg
  if (hasCartonTarget && resolvedCartonBoxes !== null) {
    const cartonFreeRe = /(?:ขาย\s*)?(?:ยก|ยด)\s*ลัง\s*แถม\s*(\d+(?:\.\d+)?)/g;
    let cfm: RegExpExecArray | null;
    while ((cfm = cartonFreeRe.exec(rawNote)) !== null) {
      const freeQty = Number(cfm[1]);
      if (Number.isFinite(freeQty) && freeQty > 0) {
        parsedFreeTiers.push({
          buyQty: resolvedCartonBoxes,
          freeQty,
          label: `ยกลังแถม ${formatPromoNumCompact(freeQty)}`,
        });
        consumedFreeSpans.push(cfm[0]);
      }
    }
  }

  if (parsedFreeTiers.length > 0) {
    const dedupedByBuy = new Map<number, PromoFreeTier>();
    for (const tier of parsedFreeTiers) {
      const key = round2(tier.buyQty);
      const existing = dedupedByBuy.get(key);
      if (!existing || tier.freeQty > existing.freeQty) {
        dedupedByBuy.set(key, tier);
      }
    }
    const sortedFreeTiers = Array.from(dedupedByBuy.values()).sort(
      (a, b) => a.buyQty - b.buyQty
    );

    if (sortedFreeTiers.length === 1) {
      freeRule = {
        buyQty: sortedFreeTiers[0].buyQty,
        freeQty: sortedFreeTiers[0].freeQty,
        label: sortedFreeTiers[0].label,
      };
    } else {
      freeRule = {
        buyQty: sortedFreeTiers[0].buyQty,
        freeQty: sortedFreeTiers[0].freeQty,
        label: sortedFreeTiers.map((tier) => tier.label).join(' / '),
        tiers: sortedFreeTiers,
      };
    }

    let cleanedAfterFree = rawNote;
    for (const span of consumedFreeSpans) {
      cleanedAfterFree = cleanedAfterFree.replace(span, ' ');
    }
    cleanedAfterFree = cleanedAfterFree
      .replace(/[,/|;]+/g, ' ')
      .replace(/\(\s*\)/g, ' ')
      .replace(/(?:^|\s)(?:และ|หรือ)(?=\s|$)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    remainingAfterFree = cleanedAfterFree;
  }

  // 2) Inspect the discount clause(s)
  let discountTiers: PromoDiscountRule[] = [];
  let textOnlyReason: string | null = null;
  let extraTextNote: string | null = null;

  const discSource = freeRule ? remainingAfterFree : rawNote;
  const discProbe = discSource.replace(/สไลด์/g, '');
  const hasDiscountKeyword = /(ลด(?!์)|%)/.test(discProbe);

  if (hasDiscountKeyword) {
    const cleanedSource = discSource.replace(/\([^)]*\)/g, ' ').trim();
    const cleanedProbe = cleanedSource.replace(/สไลด์/g, '');

    if (!/%/.test(cleanedSource)) {
      const reduceMatches = cleanedProbe.match(/ลด(?!์)/g) || [];
      if (reduceMatches.length >= 2) {
        textOnlyReason = 'multi-tier';
      } else {
        // Check Baht-per-unit carton discount:
        // e.g. "ยกลังลด 0.5.- ต่อม้วน", "ยกลังลด 0.5 บาท", "ยกลังลด ฿0.5"
        const unitBahtMatch = cleanedSource.match(
          /(?:ขาย\s*)?(?:ยก|ยด)\s*ลัง\s*ลด\s*(?:(฿)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:\.-|บาท))(?:\s*(?:ต่อ|\/)\s*([^\s\d%()]+))?/
        );
        if (unitBahtMatch) {
          const amountPerUnit = Number(unitBahtMatch[2] ?? unitBahtMatch[3]);
          const noteUnitRaw = unitBahtMatch[4] ? unitBahtMatch[4].trim() : null;
          if (Number.isFinite(amountPerUnit) && amountPerUnit > 0) {
            if (noteUnitRaw && normalizeUnit(noteUnitRaw) !== normUnit) {
              textOnlyReason = 'unit-mismatch';
            } else if (hasCartonTarget) {
              discountTiers = [
                {
                  discountType: 'unitBaht',
                  targetQty: resolvedCartonBoxes!,
                  discountPercent: 0,
                  amountPerUnit,
                  modifier: 'auto',
                  label: `ยกลังลด ${formatPromoNumCompact(amountPerUnit)} บาท`,
                  sourceKind: 'carton',
                },
              ];
            } else {
              textOnlyReason = 'invalid-carton-pkg';
            }
          } else {
            textOnlyReason = 'unparseable';
          }
        } else {
          textOnlyReason = 'non-percent';
        }
      }
    } else {
      // Percentage discount rules (single-tier OR multi-tier such as "6ชุดลด25%ยกลังตาม5%" / "6ชุดลด40%ยกลังลด45%")
      const clauseRe =
        /(?:ขาย\s*)?(?:ยก|ยด)\s*ลัง\s*(ตาม|ลด)(\s*(?:เพิ่ม\s*อีก|เพิ่ม|อีก|เหลือ|เป็น))?\s*(\d+(?:\.\d+)?)\s*%|(ขาย\s*)?(ยก\s*กล่อง|ยกล่อง|ยก\s*ถุง|ยก\s*ห่อ|ยก\s*มัด)\s*(ตาม|ลด)(\s*(?:เพิ่ม\s*อีก|เพิ่ม|อีก|เหลือ|เป็น))?\s*(\d+(?:\.\d+)?)\s*%|(\d+(?:\.\d+)?)\s*([^\s\d%()]+?)\s*(ตาม|ลด)(\s*(?:เพิ่ม\s*อีก|เพิ่ม|อีก|เหลือ|เป็น))?\s*(\d+(?:\.\d+)?)\s*%/g;

      const parsedClauses: PromoDiscountRule[] = [];
      let leftover = cleanedSource;
      let firstFailureReason: string | null = null;

      let m: RegExpExecArray | null;
      while ((m = clauseRe.exec(cleanedSource)) !== null) {
        leftover = leftover.replace(m[0], ' ');

        if (m[1] !== undefined) {
          // Carton clause: ยกลัง/ยดลัง (ลด|ตาม) N%
          const verb = m[1];
          const modKeyword = m[2] ?? '';
          const pct = Number(m[3]);
          const isFollowExtra = verb === 'ตาม';
          const modifier: PromoDiscountModifier = isFollowExtra
            ? 'add'
            : /(เพิ่ม|อีก)/.test(modKeyword)
              ? 'add'
              : /(เหลือ|เป็น)/.test(modKeyword)
                ? 'replace'
                : 'auto';

          if (pct > 0 && pct <= 100 && hasCartonTarget) {
            parsedClauses.push({
              discountType: 'percent',
              targetQty: resolvedCartonBoxes!,
              discountPercent: pct,
              amountPerUnit: 0,
              modifier,
              isFollowExtra,
              label: isFollowExtra
                ? `ยกลังตาม ${formatPromoNumCompact(pct)}%`
                : `ยกลังลด ${formatPromoNumCompact(pct)}%`,
              sourceKind: 'carton',
            });
          } else if (!firstFailureReason) {
            firstFailureReason = pct > 0 && pct <= 100 ? 'invalid-carton-pkg' : 'unparseable';
          }
        } else if (m[5] !== undefined) {
          // Pack clause: ยกกล่อง/ยกล่อง/ยกถุง/ยกห่อ/ยกมัด (ลด|ตาม) N%
          const hasSellPrefix = Boolean(m[4]);
          const rawPackWord = m[5].replace(/\s+/g, '');
          const normalizedPackWord = rawPackWord === 'ยกล่อง' ? 'ยกกล่อง' : rawPackWord;
          const verb = m[6];
          const modKeyword = m[7] ?? '';
          const pct = Number(m[8]);
          const isFollowExtra = verb === 'ตาม';
          const modifier: PromoDiscountModifier = isFollowExtra
            ? 'add'
            : /(เพิ่ม|อีก)/.test(modKeyword)
              ? 'add'
              : /(เหลือ|เป็น)/.test(modKeyword)
                ? 'replace'
                : 'auto';

          const mandatoryPack = hasSellPrefix
            ? parseMandatoryPackRule(rawNote, pkg, unit, _options)
            : null;

          if (
            pct > 0 &&
            pct <= 100 &&
            hasSellPrefix &&
            mandatoryPack?.status === 'enforced' &&
            mandatoryPack.packSize !== null &&
            mandatoryPack.packSize > 0
          ) {
            parsedClauses.push({
              discountType: 'percent',
              targetQty: mandatoryPack.packSize,
              discountPercent: pct,
              amountPerUnit: 0,
              modifier,
              isFollowExtra,
              label: `ขาย${normalizedPackWord}${isFollowExtra ? 'ตาม' : 'ลด'} ${formatPromoNumCompact(pct)}%`,
              sourceKind: 'pack',
            });
          } else if (
            pct > 0 &&
            pct <= 100 &&
            !hasSellPrefix &&
            pkgInfo.isUnitOne &&
            pkgInfo.last !== null &&
            pkgInfo.last > 1
          ) {
            parsedClauses.push({
              discountType: 'percent',
              targetQty: pkgInfo.last,
              discountPercent: pct,
              amountPerUnit: 0,
              modifier,
              isFollowExtra,
              label: `${normalizedPackWord}${isFollowExtra ? 'ตาม' : 'ลด'} ${formatPromoNumCompact(pct)}%`,
              sourceKind: 'pack',
            });
          } else if (!firstFailureReason) {
            firstFailureReason = hasSellPrefix
              ? 'invalid-mandatory-pack'
              : 'pack-requires-1-ratio';
          }
        } else if (m[9] !== undefined) {
          // Unit clause: A <unit> (ลด|ตาม) N%
          const qtyA = Number(m[9]);
          const noteUnit = m[10].trim();
          const normNoteUnit = normalizeUnit(noteUnit);
          const verb = m[11];
          const modKeyword = m[12] ?? '';
          const pct = Number(m[13]);
          const isFollowExtra = verb === 'ตาม';
          const modifier: PromoDiscountModifier = isFollowExtra
            ? 'add'
            : /(เพิ่ม|อีก)/.test(modKeyword)
              ? 'add'
              : /(เหลือ|เป็น)/.test(modKeyword)
                ? 'replace'
                : 'auto';

          if (qtyA > 0 && pct > 0 && pct <= 100 && !/(ลด|ตาม|แถม)/.test(noteUnit)) {
            if (noteUnit === 'ลัง') {
              if (hasCartonTarget) {
                parsedClauses.push({
                  discountType: 'percent',
                  targetQty: round2(qtyA * resolvedCartonBoxes!),
                  discountPercent: pct,
                  amountPerUnit: 0,
                  modifier,
                  isFollowExtra,
                  label: `${formatPromoNumCompact(qtyA)} ลัง ${isFollowExtra ? 'ตาม' : 'ลด'} ${formatPromoNumCompact(pct)}%`,
                  sourceKind: 'unit',
                });
              } else if (!firstFailureReason) {
                firstFailureReason = 'invalid-carton-pkg';
              }
            } else if (normUnit && normNoteUnit === normUnit) {
              parsedClauses.push({
                discountType: 'percent',
                targetQty: qtyA,
                discountPercent: pct,
                amountPerUnit: 0,
                modifier,
                isFollowExtra,
                label: `${formatPromoNumCompact(qtyA)} ${noteUnit} ${isFollowExtra ? 'ตาม' : 'ลด'} ${formatPromoNumCompact(pct)}%`,
                sourceKind: 'unit',
              });
            } else if (!firstFailureReason) {
              firstFailureReason = 'unit-mismatch';
            }
          } else if (!firstFailureReason) {
            firstFailureReason = 'unparseable';
          }
        }
      }

      const leftoverProbe = leftover.replace(/สไลด์/g, '').trim();
      const hasUnparsedDiscount = /(ลด(?!์)|ตาม|%)/.test(leftoverProbe);

      if (firstFailureReason) {
        textOnlyReason = firstFailureReason;
      } else if (hasUnparsedDiscount || parsedClauses.length === 0) {
        textOnlyReason = parsedClauses.length >= 1 ? 'multi-tier' : 'unparseable';
      } else {
        // Sort ascending by targetQty and ensure distinct tier thresholds
        const sorted = [...parsedClauses].sort((a, b) => a.targetQty - b.targetQty);
        const hasDuplicateTargets = sorted.some(
          (tier, idx) => idx > 0 && Math.abs(tier.targetQty - sorted[idx - 1].targetQty) < EPS
        );
        if (hasDuplicateTargets) {
          textOnlyReason = 'multi-tier';
        } else {
          discountTiers = sorted;
        }
      }
    }
  } else if (freeRule && remainingAfterFree.length > 0) {
    extraTextNote = remainingAfterFree;
  }

  const primaryDiscountRule = discountTiers.length > 0 ? discountTiers[0] : null;

  if (freeRule && primaryDiscountRule) {
    return {
      rawNote,
      kind: 'both',
      freeRule,
      discountRule: primaryDiscountRule,
      discountTiers,
      textOnlyReason: null,
      extraTextNote: textOnlyReason ? discSource : extraTextNote,
    };
  }

  if (freeRule) {
    return {
      rawNote,
      kind: 'free',
      freeRule,
      discountRule: null,
      discountTiers: [],
      textOnlyReason: null,
      extraTextNote: hasDiscountKeyword && textOnlyReason ? discSource : extraTextNote,
    };
  }

  if (primaryDiscountRule) {
    return {
      rawNote,
      kind: 'discount',
      freeRule: null,
      discountRule: primaryDiscountRule,
      discountTiers,
      textOnlyReason: null,
      extraTextNote: null,
    };
  }

  return {
    rawNote,
    kind: 'textOnly',
    freeRule: null,
    discountRule: null,
    discountTiers: [],
    textOnlyReason: textOnlyReason ?? 'unparseable',
    extraTextNote: null,
  };
}

export function getNormalizedFreeTiers(rule: PromoFreeRule): PromoFreeTier[] {
  const source =
    rule.tiers && rule.tiers.length > 0
      ? rule.tiers
      : [{ buyQty: rule.buyQty, freeQty: rule.freeQty, label: rule.label }];
  return source
    .filter((t) => Number.isFinite(t.buyQty) && Number.isFinite(t.freeQty) && t.buyQty > 0 && t.freeQty > 0)
    .slice()
    .sort((a, b) => a.buyQty - b.buyQty);
}

function computeTieredFreeQty(
  tiersDesc: readonly PromoFreeTier[],
  qty: number
): { earnedFreeQty: number; remainderQty: number } {
  let remaining = Number.isFinite(qty) && qty > 0 ? qty : 0;
  let earnedFreeQty = 0;
  for (const tier of tiersDesc) {
    const sets = Math.floor((remaining + EPS) / tier.buyQty);
    if (sets > 0) {
      earnedFreeQty = round2(earnedFreeQty + sets * tier.freeQty);
      remaining = Math.max(0, remaining - sets * tier.buyQty);
    }
  }
  const remainderQty = remaining <= EPS ? 0 : round2(remaining);
  return { earnedFreeQty, remainderQty };
}

export function evaluateFreeProgress(rule: PromoFreeRule, qty: number): FreePromoProgress {
  const safeQty = Number.isFinite(qty) && qty > 0 ? qty : 0;
  const tiersAsc = getNormalizedFreeTiers(rule);
  if (tiersAsc.length === 0) {
    return {
      rule,
      earnedFreeQty: 0,
      remainderQty: safeQty,
      isQualified: false,
      isNearNext: false,
      shortQty: 0,
      nextFreeQty: 0,
      totalIfToppedUp: 0,
    };
  }

  const tiersDesc = tiersAsc.slice().sort((a, b) => b.buyQty - a.buyQty);
  const { earnedFreeQty, remainderQty } = computeTieredFreeQty(tiersDesc, safeQty);

  // Determine if the user is close to the next step-up (either base step or a bigger bonus tier like 60->20, 120->40)
  let bestNear: { shortQty: number; nextFreeQty: number; totalIfToppedUp: number } | null = null;
  for (const tier of tiersAsc) {
    const progressInTier = safeQty - Math.floor((safeQty + EPS) / tier.buyQty) * tier.buyQty;
    const cleanedProgress = progressInTier <= EPS ? 0 : round2(progressInTier);
    if (cleanedProgress > 0 && cleanedProgress + EPS >= tier.buyQty * PROMO_NEAR_RATIO) {
      const candidateShort = round2(tier.buyQty - cleanedProgress);
      const targetQty = round2(safeQty + candidateShort);
      const atTarget = computeTieredFreeQty(tiersDesc, targetQty).earnedFreeQty;
      const gain = round2(atTarget - earnedFreeQty);
      if (gain > EPS) {
        if (
          !bestNear ||
          gain > bestNear.nextFreeQty + EPS ||
          (Math.abs(gain - bestNear.nextFreeQty) < EPS && candidateShort < bestNear.shortQty)
        ) {
          bestNear = {
            shortQty: candidateShort,
            nextFreeQty: gain,
            totalIfToppedUp: atTarget,
          };
        }
      }
    }
  }

  return {
    rule,
    earnedFreeQty,
    remainderQty,
    isQualified: earnedFreeQty > 0,
    isNearNext: Boolean(bestNear),
    shortQty: bestNear?.shortQty ?? 0,
    nextFreeQty: bestNear?.nextFreeQty ?? 0,
    totalIfToppedUp: bestNear?.totalIfToppedUp ?? earnedFreeQty,
  };
}

export interface EvaluateDiscountProgressOptions {
  billedQty?: number;
  freeQty?: number;
  freeRule?: PromoFreeRule | null;
  freeDismissed?: boolean;
}

/**
 * Compute minimum additional billed quantity required so that
 * `(billedQty + delta) + earnedFree(billedQty + delta) >= targetQty`.
 * If freebies were explicitly dismissed by the user at the current qty, counts remaining qty only.
 */
function computeAdditionalBilledQtyForTarget(
  billedQty: number,
  countedQty: number,
  targetQty: number,
  freeRule: PromoFreeRule | null | undefined,
  freeDismissed: boolean | undefined
): number {
  if (countedQty + EPS >= targetQty) return 0;
  if (!freeRule || freeDismissed || freeRule.buyQty <= 0 || freeRule.freeQty <= 0) {
    return round2(Math.max(0, targetQty - countedQty));
  }

  const tiersAsc = getNormalizedFreeTiers(freeRule);
  if (tiersAsc.length <= 1) {
    const buy = freeRule.buyQty;
    const free = freeRule.freeQty;
    const startK = Math.max(0, Math.floor((billedQty + EPS) / buy));
    const maxK = Math.ceil((targetQty + EPS) / buy) + 1;

    let bestRequiredBilled: number | null = null;
    for (let k = startK; k <= maxK; k++) {
      const minBilledForK = Math.max(billedQty, k * buy, targetQty - k * free);
      const earnedAtMin = Math.floor((minBilledForK + EPS) / buy) * free;
      const totalAtMin = minBilledForK + earnedAtMin;
      if (totalAtMin + EPS >= targetQty) {
        if (bestRequiredBilled === null || minBilledForK < bestRequiredBilled) {
          bestRequiredBilled = minBilledForK;
        }
      }
    }

    if (bestRequiredBilled !== null) {
      return round2(Math.max(0, bestRequiredBilled - billedQty));
    }
    return round2(Math.max(0, targetQty - countedQty));
  }

  // Multi-tier freebie: find smallest billed qty >= billedQty reaching targetQty
  const maxStep = Math.ceil(targetQty - countedQty);
  for (let delta = 1; delta <= maxStep; delta++) {
    const cand = billedQty + delta;
    const earned = evaluateFreeProgress(freeRule, cand).earnedFreeQty;
    if (cand + earned + EPS >= targetQty) {
      return round2(delta);
    }
  }
  return round2(Math.max(0, targetQty - countedQty));
}

export function evaluateDiscountProgress(
  ruleOrTiers: PromoDiscountRule | PromoDiscountRule[],
  qty: number,
  options?: EvaluateDiscountProgressOptions
): DiscountPromoProgress {
  const allTiers = (Array.isArray(ruleOrTiers) ? ruleOrTiers : [ruleOrTiers])
    .slice()
    .sort((a, b) => a.targetQty - b.targetQty);
  const billedQty =
    options?.billedQty !== undefined
      ? Number.isFinite(options.billedQty) && options.billedQty > 0
        ? options.billedQty
        : 0
      : Number.isFinite(qty) && qty > 0
        ? qty
        : 0;
  const freeQtyCounted =
    options?.freeQty !== undefined && Number.isFinite(options.freeQty) && options.freeQty > 0
      ? round2(options.freeQty)
      : 0;
  const countedQty =
    options?.billedQty !== undefined || options?.freeQty !== undefined
      ? round2(billedQty + freeQtyCounted)
      : billedQty;

  let activeTierIndex = -1;
  for (let i = 0; i < allTiers.length; i++) {
    if (countedQty + EPS >= allTiers[i].targetQty) {
      activeTierIndex = i;
    }
  }

  const isQualified = activeTierIndex >= 0;
  const rule = isQualified ? allTiers[activeTierIndex] : allTiers[0];
  const target = rule.targetQty;

  let baseTierRule: PromoDiscountRule | null = null;
  if (isQualified && rule.isFollowExtra) {
    for (let i = activeTierIndex - 1; i >= 0; i--) {
      if (!allTiers[i].isFollowExtra) {
        baseTierRule = allTiers[i];
        break;
      }
    }
  }

  const isNear = !isQualified && countedQty + EPS >= target * PROMO_NEAR_RATIO;
  const shortQty = isNear
    ? computeAdditionalBilledQtyForTarget(
        billedQty,
        countedQty,
        target,
        options?.freeRule,
        options?.freeDismissed
      )
    : 0;

  const nextRule =
    activeTierIndex + 1 < allTiers.length && isQualified
      ? allTiers[activeTierIndex + 1]
      : null;
  const isNearNextTier =
    Boolean(nextRule) &&
    countedQty + EPS >= nextRule!.targetQty * PROMO_NEAR_RATIO &&
    countedQty + EPS < nextRule!.targetQty;
  const nextShortQty =
    isNearNextTier && nextRule
      ? computeAdditionalBilledQtyForTarget(
          billedQty,
          countedQty,
          nextRule.targetQty,
          options?.freeRule,
          options?.freeDismissed
        )
      : 0;

  return {
    rule,
    isQualified,
    isNear,
    shortQty,
    countedQty,
    freeQtyCounted,
    activeTierIndex,
    allTiers,
    baseTierRule,
    nextRule,
    isNearNextTier,
    nextShortQty,
  };
}

export interface EvaluatePromoOptions {
  actualFreeQty?: number;
  freeDismissed?: boolean;
}

export function evaluatePromoForItem(
  note: string | undefined | null,
  pkg: string | undefined | null,
  unit: string | undefined | null,
  qty: number,
  options?: EvaluatePromoOptions
): PromoEvaluation | null {
  const parsed = parsePromoNote(note, pkg, unit);
  if (!parsed) return null;

  const free = parsed.freeRule ? evaluateFreeProgress(parsed.freeRule, qty) : null;
  const effectiveFreeQty = options?.freeDismissed
    ? 0
    : options?.actualFreeQty !== undefined
      ? Math.max(0, options.actualFreeQty)
      : free?.earnedFreeQty ?? 0;

  return {
    parsed,
    free,
    discount:
      parsed.discountTiers.length > 0
        ? evaluateDiscountProgress(parsed.discountTiers, qty, {
            billedQty: qty,
            freeQty: effectiveFreeQty,
            freeRule: parsed.freeRule,
            freeDismissed: options?.freeDismissed,
          })
        : null,
  };
}

/**
 * Legacy helper retained for type compatibility.
 * Multiple promos in one note now run concurrently; this returns the primary mode only when queried individually.
 */
export function resolveActivePromoChoice(
  parsed: ParsedPromo,
  explicitChoice?: PromoChoice | null
): PromoChoice | null {
  if (parsed.kind === 'both') {
    return explicitChoice === 'discount' ? 'discount' : 'free';
  }
  if (parsed.kind === 'free') return 'free';
  if (parsed.kind === 'discount') return 'discount';
  return null;
}

/**
 * Create a new QuotationItem representing an auto-added freebie line.
 */
export function createPromoFreeItem(mainItem: QuotationItem, freeQty: number): QuotationItem {
  return {
    id: buildPromoFreeRowId(mainItem.id),
    productId: mainItem.productId,
    code: mainItem.code,
    name: mainItem.name,
    pkg: mainItem.pkg,
    unit: mainItem.unit,
    basePrice: mainItem.basePrice,
    customPrice: mainItem.basePrice,
    qty: round2(freeQty),
    customDiscount: '0%',
    itemDiscVal: 0,
    statusMode: 'free',
    includeCash: false,
    cashPercent: mainItem.cashPercent,
    note: mainItem.note,
  };
}

/**
 * Check if a free-status row matches a given main item (used to avoid duplicating freebie rows
 * when reopening a saved quotation whose IDs may have been regenerated on load).
 */
export function doesFreeRowMatchMainItem(freeRow: QuotationItem, mainItem: QuotationItem): boolean {
  if (freeRow.statusMode !== 'free' || freeRow.id === mainItem.id) return false;
  if (freeRow.id === buildPromoFreeRowId(mainItem.id)) return true;
  if (isAutoPromoFreeRowId(freeRow.id)) return false;

  const mainCode = normalizeCodeKey(mainItem.code);
  const freeCode = normalizeCodeKey(freeRow.code);
  if (mainCode && freeCode) {
    return mainCode === freeCode;
  }
  return Boolean(mainItem.productId && freeRow.productId === mainItem.productId);
}

export interface ReconcilePromoOptions {
  catalogProducts?: Product[];
}

export interface ReconcilePromoResult {
  items: QuotationItem[];
  tracking: Record<string, PromoItemTracking>;
  notices: PromoNotice[];
  changed: boolean;
}

function buildCatalogLookup(products?: Product[]): Map<string, Product> {
  const map = new Map<string, Product>();
  if (!products) return map;
  for (const p of products) {
    if (p.id) map.set(`id:${p.id}`, p);
    const ck = normalizeCodeKey(p.code);
    if (ck) map.set(`code:${ck}`, p);
  }
  return map;
}

function findCatalogProduct(lookup: Map<string, Product>, item: QuotationItem): Product | undefined {
  if (item.productId) {
    const byId = lookup.get(`id:${item.productId}`);
    if (byId) return byId;
  }
  const ck = normalizeCodeKey(item.code);
  return ck ? lookup.get(`code:${ck}`) : undefined;
}

function clearAppliedPromoState(t: PromoItemTracking): void {
  t.appliedMode = null;
  t.appliedDiscountPct = null;
  t.appliedCustomDiscount = null;
  t.appliedUnitPrice = null;
  t.appliedDiscountLabel = null;
  t.appliedPromoBadgeTh = null;
  t.appliedPromoBadgeEn = null;
  t.originalCustomDiscount = null;
  t.originalItemDiscVal = null;
  t.originalPrice = null;
}

function revertPromoPatchIfOwned(
  item: QuotationItem,
  t: PromoItemTracking
): QuotationItem | null {
  if (!t.appliedMode) return null;

  if (t.appliedMode === 'unitPrice') {
    const matchesAppliedPrice =
      t.appliedUnitPrice !== undefined &&
      t.appliedUnitPrice !== null &&
      Math.abs((Number(item.customPrice) || 0) - t.appliedUnitPrice) < 0.005;
    if (
      matchesAppliedPrice &&
      t.originalPrice !== undefined &&
      t.originalPrice !== null
    ) {
      return { ...item, customPrice: t.originalPrice };
    }
    return null;
  }

  if (t.appliedMode === 'extra') {
    const matchesExtra =
      t.appliedDiscountPct !== undefined &&
      t.appliedDiscountPct !== null &&
      Math.abs((Number(item.itemDiscVal) || 0) - t.appliedDiscountPct) < EPS;
    if (matchesExtra) {
      return {
        ...item,
        customDiscount: t.originalCustomDiscount ?? item.customDiscount,
        itemDiscVal: t.originalItemDiscVal ?? 0,
      };
    }
    return null;
  }

  if (t.appliedMode === 'replace') {
    const curDiscNorm = parseBaseDiscountInfo(item.customDiscount).displayLabel;
    const appDiscNorm = t.appliedCustomDiscount
      ? parseBaseDiscountInfo(t.appliedCustomDiscount).displayLabel
      : null;
    const matchesCustom = Boolean(appDiscNorm && curDiscNorm === appDiscNorm);
    const matchesExtra =
      Math.abs((Number(item.itemDiscVal) || 0) - (t.appliedDiscountPct ?? 0)) < EPS;
    if (matchesCustom && matchesExtra) {
      return {
        ...item,
        customDiscount: t.originalCustomDiscount ?? item.customDiscount,
        itemDiscVal: t.originalItemDiscVal ?? 0,
      };
    }
  }
  return null;
}

function applyPercentDiscountPatch(
  item: QuotationItem,
  t: PromoItemTracking,
  rule: PromoDiscountRule,
  strategy: Extract<PercentDiscountStrategy, { action: 'extra' | 'replace' }>
): QuotationItem {
  t.originalCustomDiscount = item.customDiscount;
  t.originalItemDiscVal = Number(item.itemDiscVal) || 0;
  t.originalPrice = null;
  t.appliedUnitPrice = null;
  t.appliedMode = strategy.action === 'replace' ? 'replace' : 'extra';
  t.appliedCustomDiscount = strategy.targetCustomDiscount;
  t.appliedDiscountPct = strategy.targetItemDiscVal;
  t.appliedDiscountLabel = strategy.badgeTh;
  t.appliedPromoBadgeTh = strategy.badgeTh;
  t.appliedPromoBadgeEn = strategy.badgeEn;

  return {
    ...item,
    customDiscount: strategy.targetCustomDiscount,
    itemDiscVal: strategy.targetItemDiscVal,
  };
}

/**
 * Pure reconciliation pass over quotation items:
 * - Auto-adds/updates/removes linked `statusMode: 'free'` rows when freebie promo is active.
 * - Resolves `%` discount promos (single-tier or multi-tier including `ตาม N%`) against base `B`.
 * - Resolves `ยกลังลด X.- / X บาท / ฿X` unit-price promos cleanly via `customPrice`.
 * - Allows multiple promos in one note (`free` + `discount`) to apply CONCURRENTLY using billed qty (`statusMode === 'normal'`).
 * - Never overwrites user-entered discount/price values.
 * - Steps down or restores original values when qty drops and emits a notice when dropping below target.
 * - Respects user dismissals (`dismissedFreeAtQty`, `dismissedDiscountAtQty`) until `qty` changes.
 * - Prevents duplicate freebie rows or double-discounting when reopening saved quotations.
 */
export function reconcilePromoItems(
  items: QuotationItem[],
  prevTracking: Record<string, PromoItemTracking>,
  options?: ReconcilePromoOptions
): ReconcilePromoResult {
  let changed = false;
  const nextTracking: Record<string, PromoItemTracking> = { ...prevTracking };
  const notices: PromoNotice[] = [];
  const catalogLookup = buildCatalogLookup(options?.catalogProducts);

  const freeRowById = new Map<string, QuotationItem>();
  const claimedFreeRowIds = new Set<string>();
  const mainItemsById = new Set<string>();

  for (const it of items) {
    if (it.statusMode === 'free') {
      freeRowById.set(it.id, it);
    } else {
      mainItemsById.add(it.id);
    }
  }

  const aliveAutoFreeParentIds = new Set<string>();
  for (const it of items) {
    if (it.statusMode === 'normal') {
      aliveAutoFreeParentIds.add(it.id);
    }
  }

  const updatedMainById = new Map<string, QuotationItem>();
  const freeQtyByParentId = new Map<string, number>();
  const pairedFreeRowByParentId = new Map<string, string>();
  const removeFreeRowIds = new Set<string>();

  for (const it of items) {
    if (isAutoPromoFreeRowId(it.id)) {
      const parentId = getPromoFreeParentId(it.id);
      if (parentId && aliveAutoFreeParentIds.has(parentId)) {
        pairedFreeRowByParentId.set(parentId, it.id);
        claimedFreeRowIds.add(it.id);
      } else {
        removeFreeRowIds.add(it.id);
        changed = true;
      }
    }
  }

  for (const item of items) {
    if (item.statusMode !== 'normal') continue;

    const prevT = nextTracking[item.id] ?? {};
    const t: PromoItemTracking = { ...prevT };

    // Reset dismissals if qty changed
    if (
      t.dismissedFreeAtQty !== undefined &&
      t.dismissedFreeAtQty !== null &&
      Math.abs(t.dismissedFreeAtQty - item.qty) > EPS
    ) {
      t.dismissedFreeAtQty = null;
    }
    if (
      t.dismissedDiscountAtQty !== undefined &&
      t.dismissedDiscountAtQty !== null &&
      Math.abs(t.dismissedDiscountAtQty - item.qty) > EPS
    ) {
      t.dismissedDiscountAtQty = null;
    }

    const parsed = parsePromoNote(item.note, item.pkg, item.unit);
    if (!parsed || parsed.kind === 'textOnly') {
      const reverted = revertPromoPatchIfOwned(item, t);
      if (reverted) {
        updatedMainById.set(item.id, reverted);
        changed = true;
      }
      clearAppliedPromoState(t);
      nextTracking[item.id] = t;
      continue;
    }

    const existingAutoFreeId = pairedFreeRowByParentId.get(item.id) ?? null;

    // Pair with an unclaimed saved free row (prevents duplicating when reopening saved quote)
    let matchedFreeId: string | null = existingAutoFreeId;
    if (!matchedFreeId && (parsed.freeRule || parsed.discountTiers.length > 0)) {
      for (const candidate of items) {
        if (claimedFreeRowIds.has(candidate.id)) continue;
        if (doesFreeRowMatchMainItem(candidate, item)) {
          matchedFreeId = candidate.id;
          pairedFreeRowByParentId.set(item.id, candidate.id);
          claimedFreeRowIds.add(candidate.id);
          break;
        }
      }
    }

    // 1) Calculate FREEBIE first from billed qty ONLY: floor(billedQty / A) * B
    const freeEval = parsed.freeRule ? evaluateFreeProgress(parsed.freeRule, item.qty) : null;
    const isFreeDismissed =
      t.dismissedFreeAtQty !== undefined &&
      t.dismissedFreeAtQty !== null &&
      Math.abs(t.dismissedFreeAtQty - item.qty) < EPS;

    let effectiveFreeQty = 0;
    if (freeEval) {
      if (freeEval.earnedFreeQty > 0) {
        if (matchedFreeId) {
          const matchedRow = freeRowById.get(matchedFreeId);
          if (matchedRow) {
            if (isAutoPromoFreeRowId(matchedRow.id)) {
              if (Math.abs(matchedRow.qty - freeEval.earnedFreeQty) > EPS) {
                freeQtyByParentId.set(item.id, freeEval.earnedFreeQty);
              }
              effectiveFreeQty = freeEval.earnedFreeQty;
            } else {
              // Saved/reopened free row belonging to this item: count its actual remaining qty
              effectiveFreeQty = Math.max(0, Number(matchedRow.qty) || 0);
            }
          }
        } else if (!isFreeDismissed) {
          freeQtyByParentId.set(item.id, freeEval.earnedFreeQty);
          effectiveFreeQty = freeEval.earnedFreeQty;
        } else {
          // User manually deleted free row -> remaining free qty is 0
          effectiveFreeQty = 0;
        }
      } else if (existingAutoFreeId) {
        removeFreeRowIds.add(existingAutoFreeId);
        changed = true;
        effectiveFreeQty = 0;
        notices.push({
          id: `${item.id}-free-removed`,
          kind: 'free_removed',
          messageTh: `ถอนของแถมโปร "${freeEval.rule.label}" ของ ${item.name} เนื่องจากจำนวนไม่ครบเป้า`,
          messageEn: `Removed freebie promo "${freeEval.rule.label}" for ${item.name} (below target quantity)`,
        });
      }
    } else if (existingAutoFreeId) {
      removeFreeRowIds.add(existingAutoFreeId);
      changed = true;
      effectiveFreeQty = 0;
    } else if (matchedFreeId) {
      const matchedRow = freeRowById.get(matchedFreeId);
      if (matchedRow) {
        effectiveFreeQty = Math.max(0, Number(matchedRow.qty) || 0);
      }
    }

    // 2) Sum (billedQty + effectiveFreeQty) and 3) evaluate carton/box discount tier
    const evaluation = evaluatePromoForItem(item.note, item.pkg, item.unit, item.qty, {
      actualFreeQty: effectiveFreeQty,
      freeDismissed: isFreeDismissed,
    });

    // Handle DISCOUNT rule using combined count (billed + actual free qty)
    if (evaluation?.discount) {
      const discEval = evaluation.discount;
      const rule = discEval.rule;
      const isDismissed =
        t.dismissedDiscountAtQty !== undefined &&
        t.dismissedDiscountAtQty !== null &&
        Math.abs(t.dismissedDiscountAtQty - item.qty) < EPS;

      if (rule.discountType === 'unitBaht') {
        const curPrice = round2(Number.isFinite(item.customPrice) ? item.customPrice : item.basePrice);
        const basePriceNum = round2(Math.max(0, Number(item.basePrice) || 0));
        const hasApplied = t.appliedMode === 'unitPrice';

        // Adopt reopened saved quotation where unitBaht promo was already applied (price === basePrice - X)
        const expectedFromBase = Math.max(0, round2(basePriceNum - rule.amountPerUnit));
        const looksReopenedApplied =
          !hasApplied &&
          !isDismissed &&
          !t.manualPriceTouched &&
          basePriceNum > expectedFromBase + 0.005 &&
          Math.abs(curPrice - expectedFromBase) < 0.005;

        if (looksReopenedApplied) {
          t.appliedMode = 'unitPrice';
          t.originalPrice = basePriceNum;
          t.appliedUnitPrice = expectedFromBase;
          t.appliedDiscountLabel = rule.label;
          const badge = buildUnitBahtBadge(rule, basePriceNum);
          t.appliedPromoBadgeTh = badge.th;
          t.appliedPromoBadgeEn = badge.en;
        }

        const isOwnedNow = t.appliedMode === 'unitPrice';
        const matchesAppliedNow =
          isOwnedNow &&
          t.appliedUnitPrice !== undefined &&
          t.appliedUnitPrice !== null &&
          Math.abs(curPrice - t.appliedUnitPrice) < 0.005;

        // Detect manual price edit when it didn't come from promo
        const isManualPriceBlocking =
          !isOwnedNow &&
          (t.manualPriceTouched || Math.abs(curPrice - basePriceNum) > 0.005);

        if (discEval.isQualified) {
          if (!isOwnedNow && !isManualPriceBlocking && !isDismissed) {
            const origPrice = curPrice;
            const targetPrice = Math.max(0, round2(origPrice - rule.amountPerUnit));
            const badge = buildUnitBahtBadge(rule, origPrice);
            t.appliedMode = 'unitPrice';
            t.originalPrice = origPrice;
            t.appliedUnitPrice = targetPrice;
            t.appliedDiscountPct = null;
            t.appliedCustomDiscount = null;
            t.originalCustomDiscount = null;
            t.originalItemDiscVal = null;
            t.appliedDiscountLabel = rule.label;
            t.appliedPromoBadgeTh = badge.th;
            t.appliedPromoBadgeEn = badge.en;
            updatedMainById.set(item.id, { ...item, customPrice: targetPrice });
            changed = true;
          } else if (isOwnedNow && !matchesAppliedNow) {
            clearAppliedPromoState(t);
            t.manualPriceTouched = true;
            t.dismissedDiscountAtQty = item.qty;
          } else if (isOwnedNow && matchesAppliedNow && t.originalPrice != null) {
            const badge = buildUnitBahtBadge(rule, t.originalPrice);
            t.appliedPromoBadgeTh = badge.th;
            t.appliedPromoBadgeEn = badge.en;
          }
        } else {
          if (matchesAppliedNow && t.originalPrice !== undefined && t.originalPrice !== null) {
            const restoredPrice = t.originalPrice;
            updatedMainById.set(item.id, { ...item, customPrice: restoredPrice });
            clearAppliedPromoState(t);
            changed = true;
            notices.push({
              id: `${item.id}-disc-removed`,
              kind: 'discount_removed',
              messageTh: `ถอนโปร "${rule.label}" ของ ${item.name} เนื่องจากจำนวนไม่ครบเป้า (คืนราคา ${formatPromoPrice2(restoredPrice)})`,
              messageEn: `Removed promo "${rule.label}" for ${item.name} (below target, restored price ${formatPromoPrice2(restoredPrice)})`,
            });
          } else if (isOwnedNow) {
            clearAppliedPromoState(t);
          }
        }
      } else {
        // PERCENT discount mode (supports single-tier and multi-tier)
        const currentExtra = Number(item.itemDiscVal) || 0;
        const hasApplied = t.appliedMode === 'extra' || t.appliedMode === 'replace';

        let matchesApplied = false;
        if (t.appliedMode === 'extra') {
          matchesApplied =
            t.appliedDiscountPct !== undefined &&
            t.appliedDiscountPct !== null &&
            Math.abs(currentExtra - t.appliedDiscountPct) < EPS &&
            parseBaseDiscountInfo(item.customDiscount).displayLabel ===
              parseBaseDiscountInfo(t.originalCustomDiscount ?? item.customDiscount).displayLabel;
        } else if (t.appliedMode === 'replace') {
          const curDiscNorm = parseBaseDiscountInfo(item.customDiscount).displayLabel;
          const appDiscNorm = t.appliedCustomDiscount
            ? parseBaseDiscountInfo(t.appliedCustomDiscount).displayLabel
            : null;
          matchesApplied =
            Boolean(appDiscNorm && curDiscNorm === appDiscNorm) &&
            Math.abs(currentExtra - (t.appliedDiscountPct ?? 0)) < EPS;
        }

        // Detect reopened saved quotation where promo (including any tier) was already applied
        if (!hasApplied && !isDismissed) {
          const catalogProd = findCatalogProduct(catalogLookup, item);
          const refBaseDisc = catalogProd?.discount;
          const curDiscInfo = parseBaseDiscountInfo(item.customDiscount);

          if (refBaseDisc) {
            const refStrat = resolveTieredPercentStrategy(refBaseDisc, rule, discEval.baseTierRule);
            if (refStrat.action === 'extra' || refStrat.action === 'replace') {
              const targetDiscNorm = parseBaseDiscountInfo(refStrat.targetCustomDiscount).displayLabel;
              if (
                curDiscInfo.displayLabel === targetDiscNorm &&
                Math.abs(currentExtra - refStrat.targetItemDiscVal) < EPS
              ) {
                t.appliedMode = refStrat.action === 'replace' ? 'replace' : 'extra';
                t.originalCustomDiscount = refBaseDisc;
                t.originalItemDiscVal = 0;
                t.appliedCustomDiscount = refStrat.targetCustomDiscount;
                t.appliedDiscountPct = refStrat.targetItemDiscVal;
                t.appliedDiscountLabel = refStrat.badgeTh;
                t.appliedPromoBadgeTh = refStrat.badgeTh;
                t.appliedPromoBadgeEn = refStrat.badgeEn;
                matchesApplied = true;
              }
            }
          } else if (
            !rule.isFollowExtra &&
            rule.modifier !== 'replace' &&
            Math.abs(currentExtra - rule.discountPercent) < EPS
          ) {
            const curStrategy = resolvePercentDiscountStrategy(item.customDiscount, rule);
            if (curStrategy.action === 'extra') {
              t.appliedMode = 'extra';
              t.originalCustomDiscount = item.customDiscount;
              t.originalItemDiscVal = 0;
              t.appliedCustomDiscount = item.customDiscount;
              t.appliedDiscountPct = rule.discountPercent;
              t.appliedDiscountLabel = curStrategy.badgeTh;
              t.appliedPromoBadgeTh = curStrategy.badgeTh;
              t.appliedPromoBadgeEn = curStrategy.badgeEn;
              matchesApplied = true;
            }
          }
        }

        const isOwnedNow = t.appliedMode === 'extra' || t.appliedMode === 'replace';

        if (discEval.isQualified) {
          if (!isOwnedNow && currentExtra <= EPS && !isDismissed) {
            const strategy = resolveTieredPercentStrategy(
              item.customDiscount,
              rule,
              discEval.baseTierRule
            );
            if (strategy.action === 'extra' || strategy.action === 'replace') {
              const patched = applyPercentDiscountPatch(item, t, rule, strategy);
              updatedMainById.set(item.id, patched);
              changed = true;
            }
          } else if (isOwnedNow && !matchesApplied) {
            clearAppliedPromoState(t);
            t.dismissedDiscountAtQty = item.qty;
          } else if (isOwnedNow && matchesApplied) {
            // Re-sync tier transitions (step-up OR step-down between tiers) while keeping original B
            const baseForEval = t.originalCustomDiscount ?? item.customDiscount;
            const strategy = resolveTieredPercentStrategy(
              baseForEval,
              rule,
              discEval.baseTierRule
            );
            if (strategy.action === 'extra' || strategy.action === 'replace') {
              const needsPatch =
                parseBaseDiscountInfo(item.customDiscount).displayLabel !==
                  parseBaseDiscountInfo(strategy.targetCustomDiscount).displayLabel ||
                Math.abs(currentExtra - strategy.targetItemDiscVal) > EPS;
              if (needsPatch) {
                t.appliedMode = strategy.action === 'replace' ? 'replace' : 'extra';
                t.appliedCustomDiscount = strategy.targetCustomDiscount;
                t.appliedDiscountPct = strategy.targetItemDiscVal;
                t.appliedDiscountLabel = strategy.badgeTh;
                t.appliedPromoBadgeTh = strategy.badgeTh;
                t.appliedPromoBadgeEn = strategy.badgeEn;
                updatedMainById.set(item.id, {
                  ...item,
                  customDiscount: strategy.targetCustomDiscount,
                  itemDiscVal: strategy.targetItemDiscVal,
                });
                changed = true;
              } else {
                t.appliedDiscountLabel = strategy.badgeTh;
                t.appliedPromoBadgeTh = strategy.badgeTh;
                t.appliedPromoBadgeEn = strategy.badgeEn;
              }
            } else {
              const reverted = revertPromoPatchIfOwned(item, t);
              if (reverted) {
                updatedMainById.set(item.id, reverted);
                changed = true;
              }
              clearAppliedPromoState(t);
            }
          }
        } else {
          // Dropped below Tier 1 target -> restore original customDiscount & itemDiscVal
          if (isOwnedNow && matchesApplied) {
            const reverted = revertPromoPatchIfOwned(item, t);
            if (reverted) {
              updatedMainById.set(item.id, reverted);
              changed = true;
            }
            clearAppliedPromoState(t);
            notices.push({
              id: `${item.id}-disc-removed`,
              kind: 'discount_removed',
              messageTh: `ถอนส่วนลดโปร "${rule.label}" ของ ${item.name} เนื่องจากจำนวนไม่ครบเป้า`,
              messageEn: `Removed discount promo "${rule.label}" for ${item.name} (below target quantity)`,
            });
          } else if (isOwnedNow) {
            clearAppliedPromoState(t);
          }
        }
      }
    } else {
      // No discount rule (e.g. note edited to free-only) -> revert promo-owned discount
      const reverted = revertPromoPatchIfOwned(item, t);
      if (reverted) {
        updatedMainById.set(item.id, reverted);
        changed = true;
      }
      clearAppliedPromoState(t);
    }

    nextTracking[item.id] = t;
  }

  // Clean up tracking entries for deleted items
  for (const key of Object.keys(nextTracking)) {
    if (!mainItemsById.has(key)) {
      delete nextTracking[key];
    }
  }

  // Rebuild items list preserving order and placing new auto-free rows right below their parent
  const nextItems: QuotationItem[] = [];
  const emittedAutoFreeIds = new Set<string>();

  for (const item of items) {
    if (removeFreeRowIds.has(item.id)) continue;

    if (isAutoPromoFreeRowId(item.id)) {
      const parentId = getPromoFreeParentId(item.id);
      if (parentId && freeQtyByParentId.has(parentId)) {
        const desiredQty = freeQtyByParentId.get(parentId)!;
        if (Math.abs(item.qty - desiredQty) > EPS) {
          nextItems.push({ ...item, qty: desiredQty });
          changed = true;
        } else {
          nextItems.push(item);
        }
        emittedAutoFreeIds.add(item.id);
      } else {
        nextItems.push(item);
        emittedAutoFreeIds.add(item.id);
      }
      continue;
    }

    const updatedMain = updatedMainById.get(item.id) ?? item;
    nextItems.push(updatedMain);

    const desiredFreeQty = freeQtyByParentId.get(item.id);
    if (desiredFreeQty !== undefined && desiredFreeQty > 0) {
      const autoFreeId = buildPromoFreeRowId(item.id);
      const alreadyExists = items.some((x) => x.id === autoFreeId && !removeFreeRowIds.has(x.id));
      if (!alreadyExists && !emittedAutoFreeIds.has(autoFreeId)) {
        nextItems.push(createPromoFreeItem(updatedMain, desiredFreeQty));
        emittedAutoFreeIds.add(autoFreeId);
        changed = true;
      }
    }
  }

  return {
    items: changed ? nextItems : items,
    tracking: nextTracking,
    notices,
    changed,
  };
}

const CONTAINER_EN_MAP: Record<MandatoryPackContainerWord, string> = {
  ลัง: 'Carton only',
  กล่อง: 'Box only',
  มัด: 'Bundle only',
  ห่อ: 'Pack only',
  ถุง: 'Bag only',
};

function makePackWarning(
  triggerPhrase: string,
  containerWord: MandatoryPackContainerWord | null,
  reason: MandatoryPackWarningReason,
  warningTh: string,
  warningEn: string
): MandatoryPackRule {
  return {
    status: 'warning',
    triggerPhrase,
    containerWord,
    packSize: null,
    sourceStep: 6,
    badgeTh: `${triggerPhrase} (หาแพ็กไม่ได้)`,
    badgeEn: `${triggerPhrase} (pack unknown)`,
    warningTh,
    warningEn,
    warningReason: reason,
  };
}

function makePackEnforced(
  triggerPhrase: string,
  containerWord: MandatoryPackContainerWord | null,
  packSize: number,
  sourceStep: 1 | 2 | 3 | 4 | 5,
  badgeUnit: string,
  customBadgeTh?: string
): MandatoryPackRule {
  const sizeStr = formatPromoNumCompact(packSize);
  const unitClean = String(badgeUnit ?? '').trim();
  const badgeTh =
    customBadgeTh ??
    (unitClean ? `${triggerPhrase} ${sizeStr} ${unitClean}` : `${triggerPhrase} (${sizeStr})`);
  const enPrefix = containerWord ? CONTAINER_EN_MAP[containerWord] : 'No split';
  const badgeEn = unitClean ? `${enPrefix} · ${sizeStr} ${unitClean}` : `${enPrefix} · ${sizeStr}`;
  return {
    status: 'enforced',
    triggerPhrase,
    containerWord,
    packSize: round2(packSize),
    sourceStep,
    badgeTh,
    badgeEn,
    warningTh: null,
    warningEn: null,
    warningReason: null,
  };
}

/**
 * Parse mandatory pack selling rule from Thai `note` + `pkg` + `unit`.
 * Detects (with or without spaces): ขายยกลัง, ขายยกกล่อง, ขายยกมัด, ขายยกห่อ, ขายยกถุง, ไม่แบ่ง.
 * Notes like "ยกกล่องลด N%" WITHOUT "ขาย" are optional discount promos.
 */
export function parseMandatoryPackRule(
  note: string | undefined | null,
  pkg: string | undefined | null,
  unit: string | undefined | null,
  _options?: PromoParseOptions
): MandatoryPackRule | null {
  const rawNote = String(note ?? '')
    .replace(/\u00a0/g, ' ')
    .trim();
  if (!rawNote || rawNote === '-') return null;

  const unitDisplay = String(unit ?? '').replace(/\u00a0/g, ' ').trim();
  const normUnit = normalizeUnit(unitDisplay);

  const sellContainerMatch = rawNote.match(
    /ขาย\s*(?:(?:ยก|ยด)\s*(ลัง|กล่อง|มัด|ห่อ|ถุง)|ยกล่อง)/
  );
  const noSplitMatch = rawNote.match(/ไม่\s*แบ่ง/);

  if (!sellContainerMatch && !noSplitMatch) {
    return null;
  }

  let containerWord: MandatoryPackContainerWord | null = null;
  let triggerPhrase = 'ไม่แบ่ง';
  if (sellContainerMatch) {
    if (sellContainerMatch[1]) {
      containerWord = sellContainerMatch[1] as MandatoryPackContainerWord;
      triggerPhrase = `ขายยก${containerWord}`;
    } else {
      containerWord = 'กล่อง';
      triggerPhrase = 'ขายยกกล่อง';
    }
  }

  const pkgInfo = parsePkgInfo(pkg);
  const pkgDisplay = String(pkg ?? '').replace(/\u00a0/g, ' ').trim() || '-';

  // Strip discount/freebie clauses before inspecting explicit pack numbers in Step 1
  const packProbe = rawNote
    .replace(/(?:ขาย\s*)?\d+(?:\.\d+)?\s*แถม\s*\d+(?:\.\d+)?/g, ' ')
    .replace(
      /ลด(?:\s*(?:เพิ่ม\s*อีก|เพิ่ม|อีก|เหลือ|เป็น))?\s*(?:฿\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*(?:%|\.-|บาท))(?:\s*(?:ต่อ|\/)\s*[^\s\d%()]+)?/g,
      ' '
    )
    .replace(/\d+(?:\.\d+)?\s*%/g, ' ')
    .trim();

  // Step 1: Explicit number in note (e.g., "ขายยกกล่อง 50 อัน", "25 ใบ ไม่แบ่ง")
  const explicitMatch = packProbe.match(
    /(?:^|[\s(])(\d+(?:\.\d+)?)(?:\s*([^\s\d%().,:/"-]+))?(?=$|[\s)])/
  );
  if (explicitMatch) {
    const numVal = Number(explicitMatch[1]);
    const rawTrailingWord = explicitMatch[2] ? explicitMatch[2].trim() : '';
    const isKeywordNotUnit =
      !rawTrailingWord ||
      /^(?:ไม่แบ่ง|ไม่|ขาย|ลด|แถม)/.test(rawTrailingWord);
    const noteUnit = isKeywordNotUnit ? null : rawTrailingWord;

    if (Number.isFinite(numVal) && numVal > 0) {
      if (noteUnit && normalizeUnit(noteUnit) !== normUnit) {
        return makePackWarning(
          triggerPhrase,
          containerWord,
          'unit-mismatch',
          `หมายเหตุ "${triggerPhrase}" ระบุหน่วย "${noteUnit}" ไม่ตรงกับหน่วยสินค้า (${unitDisplay || '-'}) — ไม่บังคับจำนวน`,
          `Note "${triggerPhrase}" unit "${noteUnit}" does not match item unit (${unitDisplay || '-'}) — not enforced`
        );
      }
      const badgeLabel =
        containerWord === null && noteUnit
          ? `${formatPromoNumCompact(numVal)} ${noteUnit} ไม่แบ่ง`
          : undefined;
      return makePackEnforced(
        triggerPhrase,
        containerWord,
        numVal,
        1,
        noteUnit || unitDisplay,
        badgeLabel
      );
    }
  }

  // Step 2: Product's own unit matches ลัง/กล่อง/มัด/ห่อ/ถุง in note -> pack = 1
  if (containerWord && normUnit === containerWord) {
    return makePackEnforced(
      triggerPhrase,
      containerWord,
      1,
      2,
      unitDisplay,
      `${triggerPhrase} (1 ${unitDisplay || containerWord})`
    );
  }

  // Step 3: ขายยกลัง -> trailing number of pkg (must be > 1)
  if (containerWord === 'ลัง') {
    if (pkgInfo.last !== null && pkgInfo.last > 1) {
      return makePackEnforced(triggerPhrase, containerWord, pkgInfo.last, 3, unitDisplay);
    }
    return makePackWarning(
      triggerPhrase,
      containerWord,
      'cannot-determine-pkg',
      `กำหนด "${triggerPhrase}" แต่หาจำนวนต่อลังจากบรรจุ (${pkgDisplay}) ไม่ได้ — ไม่บังคับจำนวน`,
      `Required "${triggerPhrase}" but pack size could not be read from pkg (${pkgDisplay}) — not enforced`
    );
  }

  // Step 4: ขายยกกล่อง -> trailing number of pkg (e.g. "6 : 24" -> 24, must be > 1)
  if (containerWord === 'กล่อง') {
    if (pkgInfo.last !== null && pkgInfo.last > 1) {
      return makePackEnforced(triggerPhrase, containerWord, pkgInfo.last, 4, unitDisplay);
    }
    return makePackWarning(
      triggerPhrase,
      containerWord,
      'cannot-determine-pkg',
      `กำหนด "${triggerPhrase}" แต่หาจำนวนต่อกล่องจากบรรจุ (${pkgDisplay}) ไม่ได้ — ไม่บังคับจำนวน`,
      `Required "${triggerPhrase}" but pack size could not be read from pkg (${pkgDisplay}) — not enforced`
    );
  }

  // Step 5: มัด/ห่อ/ถุง/ไม่แบ่ง -> use X only when pkg is "1 : X" (with X > 1)
  if (pkgInfo.isUnitOne && pkgInfo.last !== null && pkgInfo.last > 1) {
    return makePackEnforced(triggerPhrase, containerWord, pkgInfo.last, 5, unitDisplay);
  }

  // Step 6: Cannot determine or pkg is not "1 : X" -> orange warning, never guess
  return makePackWarning(
    triggerPhrase,
    containerWord,
    pkgInfo.isRatio ? 'requires-1-ratio-pkg' : 'cannot-determine-pkg',
    `กำหนด "${triggerPhrase}" แต่บรรจุ (${pkgDisplay}) ไม่ใช่รูปแบบ 1 : X หรือหาแพ็กไม่ได้ — ไม่บังคับจำนวน`,
    `Required "${triggerPhrase}" but pkg (${pkgDisplay}) is not "1 : X" or pack size unknown — not enforced`
  );
}

/**
 * Initial quantity when adding a product to a quotation (1 pack if enforced, else 1).
 */
export function getInitialPromoPackQty(
  note: string | undefined | null,
  pkg: string | undefined | null,
  unit: string | undefined | null,
  options?: PromoParseOptions
): number {
  const rule = parseMandatoryPackRule(note, pkg, unit, options);
  if (rule?.status === 'enforced' && rule.packSize !== null && rule.packSize > 0) {
    return rule.packSize;
  }
  return 1;
}

export function isQtyMultipleOfPack(qty: number, packSize: number): boolean {
  if (!Number.isFinite(qty) || !Number.isFinite(packSize) || qty <= 0 || packSize <= 0) {
    return false;
  }
  const ratio = qty / packSize;
  const nearest = Math.round(ratio);
  return nearest >= 1 && Math.abs(ratio - nearest) < 1e-6;
}

/**
 * Round a typed quantity UP to the next pack multiple (minimum 1 pack).
 */
export function snapQtyToPack(
  qty: number,
  packSize: number
): { nextQty: number; adjusted: boolean } {
  const safePack = Number.isFinite(packSize) && packSize > 0 ? packSize : 1;
  const safeQty = Number.isFinite(qty) && qty > 0 ? qty : safePack;
  if (isQtyMultipleOfPack(safeQty, safePack)) {
    return { nextQty: round2(safeQty), adjusted: false };
  }
  const packs = Math.max(1, Math.ceil((safeQty - 1e-6) / safePack));
  const nextQty = round2(packs * safePack);
  return {
    nextQty,
    adjusted: Math.abs(nextQty - safeQty) > 1e-6,
  };
}

/**
 * Step quantity up or down by 1 pack (minimum 1 pack).
 */
export function stepQtyByPack(
  currentQty: number,
  packSize: number,
  delta: -1 | 1
): number {
  const safePack = Number.isFinite(packSize) && packSize > 0 ? packSize : 1;
  const safeQty = Number.isFinite(currentQty) && currentQty > 0 ? currentQty : safePack;
  if (delta > 0) {
    const packs = Math.floor((safeQty + 1e-6) / safePack) + 1;
    return round2(packs * safePack);
  }
  const packs = Math.max(1, Math.ceil((safeQty - 1e-6) / safePack) - 1);
  return round2(packs * safePack);
}

export function buildPackAdjustmentNotice(
  itemName: string,
  rule: MandatoryPackRule,
  fromQty: number,
  toQty: number
): { th: string; en: string } {
  const packStr = formatPromoNumCompact(rule.packSize ?? 1);
  const fromStr = formatPromoNumCompact(fromQty);
  const toStr = formatPromoNumCompact(toQty);
  return {
    th: `สินค้านี้${rule.triggerPhrase} (${packStr}) ปรับจาก ${fromStr} เป็น ${toStr} (${itemName})`,
    en: `"${itemName}" requires ${rule.badgeEn}: adjusted qty from ${fromStr} to ${toStr}`,
  };
}

export interface MandatoryPackMismatch {
  item: QuotationItem;
  rule: MandatoryPackRule;
  suggestedQty: number;
}

/**
 * Inspect quotation items for mandatory pack mismatches (skips free and "-" rows).
 */
export function findMandatoryPackMismatches(
  items: QuotationItem[],
  _options?: {
    catalogProducts?: readonly Product[];
  }
): MandatoryPackMismatch[] {
  const mismatches: MandatoryPackMismatch[] = [];
  for (const item of items) {
    if (item.statusMode !== 'normal') continue;
    const rule = parseMandatoryPackRule(item.note, item.pkg, item.unit);
    if (!rule || rule.status !== 'enforced' || rule.packSize === null) continue;
    if (!isQtyMultipleOfPack(item.qty, rule.packSize)) {
      mismatches.push({
        item,
        rule,
        suggestedQty: snapQtyToPack(item.qty, rule.packSize).nextQty,
      });
    }
  }
  return mismatches;
}

export type NoteInterpretationTone = 'empty' | 'general' | 'ok' | 'warning' | 'textOnly';
export type NoteInterpretationCategory =
  | 'empty'
  | 'promo'
  | 'pack'
  | 'promo_and_pack'
  | 'text_only'
  | 'pack_warning'
  | 'general';

export interface NoteInterpretationPreview {
  hasContent: boolean;
  tone: NoteInterpretationTone;
  category: NoteInterpretationCategory;
  headlineTh: string;
  headlineEn: string;
  detailsTh: string[];
  detailsEn: string[];
  promo: ParsedPromo | null;
  pack: MandatoryPackRule | null;
}

const TEXT_ONLY_REASON_TH: Record<string, string> = {
  'multi-tier': 'มีหลายขั้นราคาที่ยังไม่สามารถจับคู่เป้าได้ครบทุกขั้น — แสดงข้อความอย่างเดียว',
  'pack-requires-1-ratio': 'ยกกล่อง/ถุง/ห่อ/มัดลด ต้องใช้บรรจุรูปแบบ 1 : X เท่านั้น — แสดงข้อความอย่างเดียว',
  'invalid-carton-pkg': 'โปรยกลังต้องใช้บรรจุรูปแบบ a : b (เลขตัวหลัง > 1) — หาขนาดเป้าไม่ได้',
  'invalid-mandatory-pack': 'หาขนาดแพ็กบังคับขายไม่ได้ — แสดงข้อความอย่างเดียว',
  'unit-mismatch': 'หน่วยในหมายเหตุไม่ตรงกับหน่วยสินค้า — แสดงข้อความอย่างเดียว',
  'non-percent': 'รูปแบบส่วนลดไม่ใช่ % หรือบาทต่อหน่วย — แสดงข้อความอย่างเดียว',
  unparseable: 'อ่านเงื่อนไขโปรโมชั่นไม่ได้ — แสดงข้อความอย่างเดียว',
};

const TEXT_ONLY_REASON_EN: Record<string, string> = {
  'multi-tier': 'Unresolved multi-tier promo — text only',
  'pack-requires-1-ratio': 'Box/bag/pack discount requires 1 : X packaging — text only',
  'invalid-carton-pkg': 'Carton promo requires a : b packaging (> 1) — target unknown',
  'invalid-mandatory-pack': 'Mandatory pack size unknown — text only',
  'unit-mismatch': 'Note unit does not match product unit — text only',
  'non-percent': 'Unsupported discount format — text only',
  unparseable: 'Cannot parse promotion rule — text only',
};

/**
 * Single-source preview helper for the product editor and catalog audit.
 * Reports immediately how `note` + `pkg` + `unit` + optional base `discount` will behave in quotations.
 */
export function inspectNoteInterpretation(
  note: string | undefined | null,
  pkg: string | undefined | null,
  unit: string | undefined | null,
  discount?: string | undefined | null,
  options?: PromoParseOptions
): NoteInterpretationPreview {
  const rawNote = String(note ?? '')
    .replace(/\u00a0/g, ' ')
    .trim();
  const unitDisplay = String(unit ?? '').trim();

  if (!rawNote || rawNote === '-') {
    return {
      hasContent: false,
      tone: 'empty',
      category: 'empty',
      headlineTh: 'ไม่มีหมายเหตุโปรโมชั่นหรือเงื่อนไขบังคับจำนวน',
      headlineEn: 'No promotion or pack rule',
      detailsTh: [],
      detailsEn: [],
      promo: null,
      pack: null,
    };
  }

  const promo = parsePromoNote(rawNote, pkg, unit, options);
  const pack = parseMandatoryPackRule(rawNote, pkg, unit, options);
  const baseInfo = discount !== undefined ? parseBaseDiscountInfo(discount) : null;

  const detailsTh: string[] = [];
  const detailsEn: string[] = [];

  // Mandatory pack summary
  if (pack?.status === 'enforced' && pack.packSize !== null) {
    detailsTh.push(
      `บังคับขายเต็มแพ็ก: ${pack.badgeTh} (เริ่มต้น ${formatPromoNumCompact(pack.packSize)} ${unitDisplay || 'หน่วย'})`
    );
    detailsEn.push(`Mandatory pack: ${pack.badgeEn}`);
  } else if (pack?.status === 'warning' && pack.warningTh) {
    detailsTh.push(pack.warningTh);
    detailsEn.push(pack.warningEn || pack.warningTh);
  }

  // Promo summary
  if (promo) {
    if (promo.kind === 'textOnly') {
      const reasonKey = promo.textOnlyReason || 'unparseable';
      detailsTh.push(TEXT_ONLY_REASON_TH[reasonKey] ?? TEXT_ONLY_REASON_TH.unparseable);
      detailsEn.push(TEXT_ONLY_REASON_EN[reasonKey] ?? TEXT_ONLY_REASON_EN.unparseable);
    } else {
      if (promo.freeRule) {
        if (promo.freeRule.tiers && promo.freeRule.tiers.length > 1) {
          const stepsDesc = promo.freeRule.tiers
            .map((tier) => `${formatPromoNumCompact(tier.buyQty)} แถม ${formatPromoNumCompact(tier.freeQty)}`)
            .join(' / ');
          const topTier = promo.freeRule.tiers[promo.freeRule.tiers.length - 1];
          detailsTh.push(
            `โปรของแถมหลายขั้น: ${stepsDesc} (คำนวณแบบขั้นบันไดอัตโนมัติ เช่น ${formatPromoNumCompact(topTier.buyQty)} → แถม ${formatPromoNumCompact(topTier.freeQty)}, ${formatPromoNumCompact(topTier.buyQty * 2)} → แถม ${formatPromoNumCompact(topTier.freeQty * 2)})`
          );
          detailsEn.push(`Tiered freebie promo: ${stepsDesc}`);
        } else {
          detailsTh.push(
            `โปรของแถม: ${promo.freeRule.label} (แถมอัตโนมัติ = floor(จำนวนคิดเงิน / ${formatPromoNumCompact(promo.freeRule.buyQty)}) × ${formatPromoNumCompact(promo.freeRule.freeQty)})`
          );
          detailsEn.push(`Freebie promo: ${promo.freeRule.label}`);
        }
      }
      if (promo.discountTiers.length > 0) {
        if (promo.discountTiers.length === 1) {
          const rule = promo.discountTiers[0];
          if (rule.discountType === 'unitBaht') {
            detailsTh.push(
              `โปรลดราคา: ครบ ${formatPromoNumCompact(rule.targetQty)} ${unitDisplay || 'หน่วย'} ลด ${formatPromoNumCompact(rule.amountPerUnit)} บาท/หน่วย`
            );
            detailsEn.push(
              `Unit discount: at ${formatPromoNumCompact(rule.targetQty)}, -${formatPromoNumCompact(rule.amountPerUnit)} THB/unit`
            );
          } else {
            let stratNoteTh = '';
            let stratNoteEn = '';
            if (baseInfo && discount !== undefined) {
              const strat = resolveTieredPercentStrategy(discount, rule, null);
              if (strat.action === 'extra' || strat.action === 'replace') {
                stratNoteTh = ` · ${strat.badgeTh}`;
                stratNoteEn = ` · ${strat.badgeEn}`;
              } else if (strat.action === 'equal') {
                stratNoteTh = ` · เท่ากับส่วนลดเดิม (${baseInfo.displayLabel}) ไม่เปลี่ยนค่า`;
                stratNoteEn = ` · Equals base discount (${baseInfo.displayLabel}), text only`;
              } else if (strat.action === 'textOnly' && strat.reason === 'base-is-amount') {
                stratNoteTh = ` · ส่วนลดเดิม "${baseInfo.displayLabel}" เป็นบาท แสดงข้อความอย่างเดียว`;
                stratNoteEn = ` · Base discount "${baseInfo.displayLabel}" is Baht amount, text only`;
              }
            }
            detailsTh.push(
              `โปรส่วนลด: ครบ ${formatPromoNumCompact(rule.targetQty)} ${unitDisplay || 'หน่วย'} -> ${rule.label}${stratNoteTh}`
            );
            detailsEn.push(
              `Percent promo: at ${formatPromoNumCompact(rule.targetQty)} -> ${rule.label}${stratNoteEn}`
            );
          }
        } else {
          const tierPartsTh = promo.discountTiers.map((tier, idx) => {
            const prevTier = idx > 0 ? promo.discountTiers[idx - 1] : null;
            let stratTag = '';
            if (baseInfo && discount !== undefined) {
              const strat = resolveTieredPercentStrategy(
                discount,
                tier,
                tier.isFollowExtra ? prevTier : null
              );
              if (strat.action === 'extra' || strat.action === 'replace') {
                stratTag = ` [${strat.badgeTh}]`;
              } else if (strat.action === 'textOnly') {
                stratTag = ' [แสดงข้อความอย่างเดียว]';
              }
            }
            return `ขั้น ${idx + 1}: ครบ ${formatPromoNumCompact(tier.targetQty)} ${unitDisplay || ''} -> ${tier.label}${stratTag}`;
          });
          detailsTh.push(`โปรหลายขั้นราคา (${promo.discountTiers.length} ขั้น): ${tierPartsTh.join(' / ')}`);
          detailsEn.push(`Multi-tier discount (${promo.discountTiers.length} tiers)`);
        }
      }
      if (promo.kind === 'both') {
        detailsTh.push(
          'ใช้ได้ทั้งโปรของแถมและส่วนลดพร้อมกัน (ของแถมคิดจากจำนวนคิดเงิน; เป้ายกลัง/ยกกล่องนับรวมจำนวนคิดเงิน + ของแถม)'
        );
        detailsEn.push(
          'Freebie (from billed qty) and carton/box discount (from billed + free qty) apply concurrently'
        );
      }
      if (promo.extraTextNote) {
        detailsTh.push(`หมายเหตุส่วนที่เหลือ: ${promo.extraTextNote} (แสดงข้อความอย่างเดียว)`);
        detailsEn.push(`Extra text: ${promo.extraTextNote}`);
      }
    }
  }

  // Classify tone & category
  const hasActivePromo = Boolean(promo && promo.kind !== 'textOnly');
  const hasEnforcedPack = Boolean(pack?.status === 'enforced');
  const hasPackWarning = Boolean(pack?.status === 'warning');
  const hasTextOnlyPromo = Boolean(promo && promo.kind === 'textOnly');
  const isBaseAmountTextOnly = Boolean(
    hasActivePromo &&
      discount !== undefined &&
      promo!.discountTiers.length > 0 &&
      promo!.discountTiers[0].discountType === 'percent' &&
      resolveTieredPercentStrategy(discount, promo!.discountTiers[0], null).action === 'textOnly'
  );

  if (hasPackWarning) {
    return {
      hasContent: true,
      tone: 'warning',
      category: 'pack_warning',
      headlineTh: 'คำเตือน: บังคับจำนวนขายไม่ได้ (หาแพ็กไม่พบ/หน่วยไม่ตรง)',
      headlineEn: 'Warning: Mandatory pack could not be resolved',
      detailsTh,
      detailsEn,
      promo,
      pack,
    };
  }

  if (hasActivePromo && hasEnforcedPack) {
    return {
      hasContent: true,
      tone: 'ok',
      category: 'promo_and_pack',
      headlineTh: 'อ่านได้: บังคับจำนวนขายเต็มแพ็ก + โปรโมชั่นอัตโนมัติ',
      headlineEn: 'Parsed: Mandatory pack + Auto promotion',
      detailsTh,
      detailsEn,
      promo,
      pack,
    };
  }

  if (hasActivePromo) {
    return {
      hasContent: true,
      tone: isBaseAmountTextOnly ? 'textOnly' : 'ok',
      category: isBaseAmountTextOnly ? 'text_only' : 'promo',
      headlineTh: isBaseAmountTextOnly
        ? 'แสดงข้อความอย่างเดียว (ส่วนลดเดิมเป็นจำนวนเงินบาท)'
        : promo!.kind === 'both'
          ? 'อ่านได้: ใช้หลายโปรพร้อมกัน (แถม + ส่วนลด)'
          : promo!.discountTiers.length > 1
            ? 'อ่านได้: โปรส่วนลดหลายขั้นราคาอัตโนมัติ'
            : 'อ่านได้: โปรโมชั่นอัตโนมัติ',
      headlineEn: isBaseAmountTextOnly
        ? 'Text-only (base discount is Baht amount)'
        : 'Parsed: Active promotion',
      detailsTh,
      detailsEn,
      promo,
      pack,
    };
  }

  if (hasEnforcedPack) {
    return {
      hasContent: true,
      tone: 'ok',
      category: 'pack',
      headlineTh: 'อ่านได้: บังคับจำนวนขายเต็มแพ็ก',
      headlineEn: 'Parsed: Mandatory pack quantity',
      detailsTh,
      detailsEn,
      promo,
      pack,
    };
  }

  if (hasTextOnlyPromo) {
    return {
      hasContent: true,
      tone: 'textOnly',
      category: 'text_only',
      headlineTh: 'แสดงข้อความอย่างเดียว (ไม่สามารถคำนวณโปรอัตโนมัติได้)',
      headlineEn: 'Text-only (promotion cannot be auto-applied)',
      detailsTh,
      detailsEn,
      promo,
      pack,
    };
  }

  return {
    hasContent: true,
    tone: 'general',
    category: 'general',
    headlineTh: 'หมายเหตุข้อมูลสินค้าทั่วไป (ไม่มีโปรโมชั่น/ไม่บังคับจำนวน)',
    headlineEn: 'General product remark (no promo / no pack rule)',
    detailsTh: [rawNote],
    detailsEn: [rawNote],
    promo,
    pack,
  };
}


