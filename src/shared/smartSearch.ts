import {
  normalizeItemCodeKey,
  type CustomerItemPriceHistoryEntry,
} from './quotationHistoryHelpers.ts';
import type { Product, UserRole } from './types.ts';

const productSearchIndexCache = new WeakMap<Product, string>();

/**
 * Returns cached lowercase search text (`code\0name\0note`) for a Product
 * reference so large-catalog searches avoid reallocating 3× toLowerCase strings
 * per item on every keystroke.
 */
export function getProductSearchIndexText(product: Product): string {
  let cached = productSearchIndexCache.get(product);
  if (cached === undefined) {
    cached = `${String(product.code || '').toLowerCase()}\0${String(product.name || '').toLowerCase()}\0${String(product.note || '').toLowerCase()}`;
    productSearchIndexCache.set(product, cached);
  }
  return cached;
}

/**
 * Collects up to `maxMatches` products whose code, name, or note contains `kw`
 * (already trimmed & lowercased) without allocating temporary arrays across the
 * full catalog.
 */
export function findProductMatchesWithLimit(
  products: readonly Product[],
  queryLower: string,
  maxMatches: number
): Product[] {
  if (maxMatches <= 0) return [];
  if (!queryLower) return products.slice(0, maxMatches);
  const matched: Product[] = [];
  for (let i = 0; i < products.length; i += 1) {
    const p = products[i];
    if (getProductSearchIndexText(p).includes(queryLower)) {
      matched.push(p);
      if (matched.length >= maxMatches) break;
    }
  }
  return matched;
}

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

  if (!kw) {
    return rankSmartProductMatches(products.slice(0, limit * 2), historyMap, kw).slice(0, limit);
  }

  const candidatePool: Product[] = [];
  const candidateCap = Math.max(limit * 4, 80);
  for (let i = 0; i < products.length; i += 1) {
    const p = products[i];
    if (
      p.code.toLowerCase().includes(kw) ||
      p.name.toLowerCase().includes(kw)
    ) {
      candidatePool.push(p);
      if (candidatePool.length >= candidateCap && !p.code.toLowerCase().startsWith(kw)) {
        // Continue scanning briefly for exact/prefix hits only up to 2x cap
        if (candidatePool.length >= candidateCap * 2) break;
      }
    }
  }

  return rankSmartProductMatches(candidatePool, historyMap, kw).slice(0, limit);
}

