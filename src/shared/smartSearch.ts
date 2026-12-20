import {
  normalizeItemCodeKey,
  type CustomerItemPriceHistoryEntry,
} from './quotationHistoryHelpers.ts';
import type { Product, UserRole } from './types.ts';

export function canUseSmartPriceSearch(role?: UserRole | string | null): boolean {
  return role === 'Super Admin' || role === 'Admin';
}

/**
 * Ranks product search results so items previously purchased by the selected
 * customer appear first, while keeping stable relevance order inside each group.
 */
export function rankSmartProductMatches(
  matches: Product[],
  pastItemHistoryMap: Map<string, CustomerItemPriceHistoryEntry[]>,
  query: string
): Product[] {
  const kw = query.trim().toLowerCase();
  if (matches.length <= 1) return matches;

  return [...matches].sort((a, b) => {
    const aCode = a.code.toLowerCase();
    const bCode = b.code.toLowerCase();
    const aExact = kw && (aCode === kw || a.name.toLowerCase() === kw) ? 1 : 0;
    const bExact = kw && (bCode === kw || b.name.toLowerCase() === kw) ? 1 : 0;
    if (aExact !== bExact) return bExact - aExact;

    const aPrefix = kw && aCode.startsWith(kw) ? 1 : 0;
    const bPrefix = kw && bCode.startsWith(kw) ? 1 : 0;
    if (aPrefix !== bPrefix) return bPrefix - aPrefix;

    const aPast = (pastItemHistoryMap.get(normalizeItemCodeKey(a.code))?.length ?? 0) > 0 ? 1 : 0;
    const bPast = (pastItemHistoryMap.get(normalizeItemCodeKey(b.code))?.length ?? 0) > 0 ? 1 : 0;
    if (aPast !== bPast) return bPast - aPast;

    return 0;
  });
}
