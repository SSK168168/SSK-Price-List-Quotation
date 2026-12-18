import { getCategoryLabel, type Language } from './i18n.ts';
import { MAIN_CATEGORIES } from './quotationMath.ts';
import type { CategoryCode, CategoryRuleItem, Product } from './types.ts';

export interface ResolvedCategoryCard {
  key: string;
  name: string;
  description: string;
  prefixes: string[];
  keywords: string[];
  codes: string[];
  fallbackCategoryCode?: CategoryCode;
  count: number;
}

export function splitRuleTokens(raw?: string): string[] {
  if (!raw) return [];
  return String(raw)
    .split(/[,;|/\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function inferFallbackCategoryCode(name: string, code?: string): CategoryCode | undefined {
  const combined = `${name} ${code || ''}`.trim().toLowerCase();
  if (!combined) return undefined;
  if (
    combined.includes('hardware') ||
    combined.includes('ฮาร์ดแวร์') ||
    combined.includes('กลอน') ||
    combined.includes('กุญแจ') ||
    combined.includes('บานพับ') ||
    combined.includes('สกรู')
  ) {
    return 'HARDWARE';
  }
  if (
    combined.includes('construction') ||
    combined.includes('ก่อสร้าง') ||
    combined.includes('ประปา') ||
    combined.includes('ไฟฟ้า') ||
    combined.includes('เกรียง') ||
    combined.includes('ปูน')
  ) {
    return 'CONSTRUCTION';
  }
  if (
    combined.includes('tools') ||
    combined.includes('tool') ||
    combined.includes('เครื่องมือ') ||
    combined.includes('เซฟตี้') ||
    combined.includes('ช่าง')
  ) {
    return 'TOOLS';
  }
  return undefined;
}

export function matchesCategoryCard(product: Product, card: ResolvedCategoryCard): boolean {
  const prodCatRaw = String(product.category || '').trim();
  const prodCat = prodCatRaw.toLowerCase();

  // Direct match against Price list Column I value
  if (card.key.startsWith('col:')) {
    const targetRaw = String(card.codes[0] ?? '').trim().toLowerCase();
    return prodCat === targetRaw;
  }

  const prodCode = String(product.code || '').trim().toLowerCase();
  const prodCodePrefix = prodCode.split('-')[0] || '';
  const prodName = String(product.name || '').trim().toLowerCase();
  const prodNote = String(product.note || '').trim().toLowerCase();

  const hasExplicitRules =
    card.prefixes.length > 0 || card.keywords.length > 0 || card.codes.length > 0;

  if (hasExplicitRules) {
    if (card.prefixes.length > 0) {
      for (const prefix of card.prefixes) {
        const p = prefix.toLowerCase();
        if (p && (prodCode.startsWith(p) || prodCodePrefix === p)) {
          return true;
        }
      }
    }
    if (card.keywords.length > 0) {
      for (const kw of card.keywords) {
        const k = kw.toLowerCase();
        if (k && (prodName.includes(k) || prodNote.includes(k) || prodCode.includes(k))) {
          return true;
        }
      }
    }
    if (card.codes.length > 0) {
      for (const code of card.codes) {
        const c = code.toLowerCase();
        if (c && prodCat === c) {
          return true;
        }
      }
    }
    return false;
  }

  const cardNameLower = card.name.trim().toLowerCase();
  if (cardNameLower && prodCat === cardNameLower) {
    return true;
  }
  if (card.fallbackCategoryCode && product.category === card.fallbackCategoryCode) {
    return true;
  }
  if (cardNameLower && (prodName.includes(cardNameLower) || prodNote.includes(cardNameLower))) {
    return true;
  }
  return false;
}

function isOtherCategoryName(name: string): boolean {
  const normalized = String(name || '')
    .replace(/\s+/g, '')
    .toLowerCase();
  return (
    normalized === 'อื่นๆ' ||
    normalized === 'other' ||
    normalized === 'others'
  );
}

function getCategorySortRank(card: ResolvedCategoryCard): number {
  const rawCode = String(card.codes[0] || '').trim();
  if (!rawCode && (card.name === 'ไม่ระบุประเภท' || card.name === 'Uncategorized')) {
    return 2;
  }
  if (isOtherCategoryName(card.name) || isOtherCategoryName(rawCode)) {
    return 1;
  }
  return 0;
}

export function compareCategoryCards(
  a: ResolvedCategoryCard,
  b: ResolvedCategoryCard
): number {
  const rankDiff = getCategorySortRank(a) - getCategorySortRank(b);
  if (rankDiff !== 0) return rankDiff;
  return a.name.localeCompare(b.name, 'th-TH', {
    sensitivity: 'base',
    numeric: true,
  });
}

export function buildCategoryCards(
  rules: CategoryRuleItem[],
  products: Product[],
  lang: Language
): ResolvedCategoryCard[] {
  // Primary source: Price list Column I (product.category)
  if (Array.isArray(products) && products.length > 0) {
    const ruleDescriptionMap = new Map<string, string>();
    if (Array.isArray(rules)) {
      for (const r of rules) {
        const desc = String(r.description || '').trim();
        if (!desc) continue;
        if (r.name) ruleDescriptionMap.set(r.name.trim().toLowerCase(), desc);
        if (r.code) ruleDescriptionMap.set(r.code.trim().toLowerCase(), desc);
      }
    }

    const groups = new Map<
      string,
      {
        rawCat: string;
        count: number;
        sampleNames: string[];
      }
    >();

    for (const p of products) {
      const rawCat = String(p.category || '').trim();
      const mapKey = rawCat.toLowerCase();
      const existing = groups.get(mapKey);
      if (existing) {
        existing.count += 1;
        if (existing.sampleNames.length < 3 && p.name && !existing.sampleNames.includes(p.name)) {
          existing.sampleNames.push(p.name);
        }
      } else {
        groups.set(mapKey, {
          rawCat,
          count: 1,
          sampleNames: p.name ? [p.name] : [],
        });
      }
    }

    const cards: ResolvedCategoryCard[] = Array.from(groups.entries()).map(([mapKey, grp]) => {
      const isStandard =
        grp.rawCat === 'HARDWARE' ||
        grp.rawCat === 'CONSTRUCTION' ||
        grp.rawCat === 'TOOLS';

      let displayName: string;
      let description: string;

      if (!grp.rawCat) {
        displayName = lang === 'en' ? 'Uncategorized' : 'ไม่ระบุประเภท';
        description =
          grp.sampleNames.length > 0
            ? grp.sampleNames.join(', ')
            : lang === 'en'
              ? 'Products without category in Column I'
              : 'สินค้าที่ยังไม่ระบุประเภทในคอลัมน์ I';
      } else if (isStandard) {
        const meta = getCategoryLabel(grp.rawCat, lang);
        displayName = meta.label;
        description = ruleDescriptionMap.get(mapKey) || meta.description;
      } else {
        displayName = grp.rawCat;
        description =
          ruleDescriptionMap.get(mapKey) ||
          (grp.sampleNames.length > 0 ? grp.sampleNames.join(', ') : grp.rawCat);
      }

      return {
        key: `col:${mapKey}`,
        name: displayName,
        description,
        prefixes: [],
        keywords: [],
        codes: [grp.rawCat],
        count: grp.count,
      };
    });

    cards.sort(compareCategoryCards);

    return cards;
  }

  // Fallback when products are not loaded yet
  if (Array.isArray(rules) && rules.length > 0) {
    return rules
      .filter((r) => String(r.name || '').trim())
      .map((rule) => ({
        key: `rule:${rule.name.trim().toLowerCase()}`,
        name: rule.name.trim(),
        description: String(rule.description || '').trim() || rule.name.trim(),
        prefixes: splitRuleTokens(rule.prefix),
        keywords: splitRuleTokens(rule.keywords),
        codes: splitRuleTokens(rule.code),
        fallbackCategoryCode: inferFallbackCategoryCode(rule.name, rule.code),
        count: 0,
      }))
      .sort(compareCategoryCards);
  }

  return MAIN_CATEGORIES.map((cat) => {
    const meta = getCategoryLabel(cat.code, lang);
    return {
      key: `col:${cat.code.toLowerCase()}`,
      name: meta.label,
      description: meta.description,
      prefixes: [],
      keywords: [],
      codes: [cat.code],
      fallbackCategoryCode: cat.code,
      count: 0,
    };
  }).sort(compareCategoryCards);
}
