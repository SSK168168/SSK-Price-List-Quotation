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
  const prodCode = String(product.code || '').trim().toLowerCase();
  const prodCodePrefix = prodCode.split('-')[0] || '';
  const prodName = String(product.name || '').trim().toLowerCase();
  const prodNote = String(product.note || '').trim().toLowerCase();
  const prodCat = String(product.category || '').trim().toLowerCase();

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

  // When Category_Rules row only specifies ประเภทสินค้าหลัก (no explicit prefix/keywords/code)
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

export function buildCategoryCards(
  rules: CategoryRuleItem[],
  products: Product[],
  lang: Language
): ResolvedCategoryCard[] {
  if (Array.isArray(rules) && rules.length > 0) {
    const groupedMap = new Map<string, ResolvedCategoryCard>();

    for (const rule of rules) {
      const displayName = String(rule.name || '').trim();
      if (!displayName) continue;
      const key = `rule:${displayName.toLowerCase()}`;
      const existing = groupedMap.get(key);

      const nextPrefixes = splitRuleTokens(rule.prefix);
      const nextKeywords = splitRuleTokens(rule.keywords);
      const nextCodes = splitRuleTokens(rule.code);
      const nextDesc = String(rule.description || '').trim();

      if (existing) {
        for (const p of nextPrefixes) {
          if (!existing.prefixes.includes(p)) existing.prefixes.push(p);
        }
        for (const k of nextKeywords) {
          if (!existing.keywords.includes(k)) existing.keywords.push(k);
        }
        for (const c of nextCodes) {
          if (!existing.codes.includes(c)) existing.codes.push(c);
        }
        if (!existing.description && nextDesc) {
          existing.description = nextDesc;
        }
        if (!existing.fallbackCategoryCode) {
          existing.fallbackCategoryCode = inferFallbackCategoryCode(displayName, rule.code);
        }
      } else {
        const descParts: string[] = [];
        if (nextDesc) descParts.push(nextDesc);
        else if (nextKeywords.length > 0) descParts.push(nextKeywords.slice(0, 6).join(', '));
        else if (nextPrefixes.length > 0) descParts.push(`รหัส ${nextPrefixes.slice(0, 6).join(', ')}`);

        groupedMap.set(key, {
          key,
          name: displayName,
          description: descParts.join(' · ') || displayName,
          prefixes: nextPrefixes,
          keywords: nextKeywords,
          codes: nextCodes,
          fallbackCategoryCode: inferFallbackCategoryCode(displayName, rule.code),
          count: 0,
        });
      }
    }

    const cards = Array.from(groupedMap.values());
    if (cards.length > 0) {
      for (const card of cards) {
        let count = 0;
        for (const p of products) {
          if (matchesCategoryCard(p, card)) count++;
        }
        card.count = count;
      }
      return cards;
    }
  }

  // Fallback to default 3 categories when Category_Rules sheet is empty or missing
  return MAIN_CATEGORIES.map((cat) => {
    const meta = getCategoryLabel(cat.code, lang);
    const count = products.filter((p) => p.category === cat.code).length;
    return {
      key: cat.code,
      name: meta.label,
      description: meta.description,
      prefixes: [],
      keywords: [],
      codes: [cat.code],
      fallbackCategoryCode: cat.code,
      count,
    };
  });
}
