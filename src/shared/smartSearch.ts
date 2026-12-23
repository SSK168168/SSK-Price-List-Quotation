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

export interface SpotlightSearchOptions {
  limit?: number;
  userRole?: UserRole | string | null;
  pastItemHistoryMap?: Map<string, CustomerItemPriceHistoryEntry[]>;
}

/**
 * Searches products by code or name (same dataset as ProductsPage), ranks via
 * rankSmartProductMatches (only using customer price history for authorized roles),
 * and caps results to `limit` (default 20).
 */
export function searchProductsForSpotlight(
  products: Product[],
  query: string,
  options: SpotlightSearchOptions = {}
): Product[] {
  const limit = options.limit ?? 20;
  if (limit <= 0) return [];
  const kw = query.trim().toLowerCase();
  const historyMap = canUseSmartPriceSearch(options.userRole) && options.pastItemHistoryMap
    ? options.pastItemHistoryMap
    : new Map<string, CustomerItemPriceHistoryEntry[]>();

  const matches = kw
    ? products.filter(
        (p) =>
          p.code.toLowerCase().includes(kw) ||
          p.name.toLowerCase().includes(kw)
      )
    : products;

  return rankSmartProductMatches(matches, historyMap, kw).slice(0, limit);
}

