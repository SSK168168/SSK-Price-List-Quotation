import type { QuotationItem } from './types';

export const A4_ITEMS_PER_PAGE = 15;
export const A4_PAGE_WIDTH_PX = 794;
export const A4_PAGE_HEIGHT_PX = 1118;

export const A4_COL_WIDTHS = [
  '4.5%',
  '11%',
  '28%',
  '12.5%',
  '10.5%',
  '7.5%',
  '6.5%',
  '6.5%',
  '13%',
] as const;

export const A4_ROW_DENSITY_TIERS = [
  { tier: 0, cellPaddingY: 5, lineHeight: 1.35 },
  { tier: 1, cellPaddingY: 3, lineHeight: 1.2 },
  { tier: 2, cellPaddingY: 1.5, lineHeight: 1.15 },
] as const;

export type A4RowDensityTier = (typeof A4_ROW_DENSITY_TIERS)[number]['tier'];

export interface QuotationPageSlice {
  pageIndex: number;
  pageNumber: number;
  totalPages: number;
  startIndex: number;
  items: QuotationItem[];
  isFirstPage: boolean;
  isLastPage: boolean;
}

/**
 * Splits quotation items into fixed-size A4 pages (default max 15 items/page).
 * - 0 items -> 1 empty page (page 1/1)
 * - 1..15 items -> 1 page (page 1/1, never creates a blank second page)
 * - 16..30 items -> 2 pages (1..15, 16..n)
 * - 31 items -> 3 pages (1..15, 16..30, 31)
 * Free-gift items count as 1 normal row and preserve sequential numbering.
 */
export function paginateQuotationItems(
  items: QuotationItem[],
  itemsPerPage: number = A4_ITEMS_PER_PAGE
): QuotationPageSlice[] {
  const safeLimit = Math.max(1, Math.floor(itemsPerPage) || A4_ITEMS_PER_PAGE);
  if (!Array.isArray(items) || items.length === 0) {
    return [
      {
        pageIndex: 0,
        pageNumber: 1,
        totalPages: 1,
        startIndex: 0,
        items: [],
        isFirstPage: true,
        isLastPage: true,
      },
    ];
  }

  const totalPages = Math.ceil(items.length / safeLimit);
  const pages: QuotationPageSlice[] = [];
  for (let pageIndex = 0; pageIndex < totalPages; pageIndex++) {
    const startIndex = pageIndex * safeLimit;
    pages.push({
      pageIndex,
      pageNumber: pageIndex + 1,
      totalPages,
      startIndex,
      items: items.slice(startIndex, startIndex + safeLimit),
      isFirstPage: pageIndex === 0,
      isLastPage: pageIndex === totalPages - 1,
    });
  }
  return pages;
}

/**
 * Returns the font size (in px) for the right-aligned Amount cell so that:
 * - Values up to 999,999.99 (10 chars) stay crisp at 12px on a single line.
 * - Values above 999,999.99 shrink smoothly so every digit remains visible without clipping.
 */
export function getAmountCellFontSizePx(formattedAmount: string): number {
  const len = String(formattedAmount || '').trim().length;
  if (len <= 10) return 12;
  if (len <= 12) return 10.5;
  if (len <= 14) return 9.5;
  return 8.5;
}

/**
 * Returns the font size (in px) for the Unit Price cell (10.5% width) so
 * large prices such as 999,999.99 or 1,234,567.89 stay strictly inside the cell border.
 */
export function getUnitPriceCellFontSizePx(formattedPrice: string): number {
  const len = String(formattedPrice || '').trim().length;
  if (len <= 9) return 12;
  if (len <= 10) return 10.5;
  if (len <= 12) return 9.5;
  return 8.5;
}

/**
 * Builds the output filename for an exported quotation image page.
 * Single-page documents keep the original filename (e.g., `QT-001.jpg`).
 * Multi-page documents append `_p{pageNumber}` before the extension (e.g., `QT-001_p1.jpg`).
 */
export function buildPagedExportFilename(
  baseFilename: string,
  pageNumber: number,
  totalPages: number
): string {
  const trimmed = String(baseFilename || '').trim();
  if (totalPages <= 1) return trimmed;
  const dotIdx = trimmed.lastIndexOf('.');
  if (dotIdx <= 0) {
    return `${trimmed}_p${pageNumber}`;
  }
  const stem = trimmed.slice(0, dotIdx);
  const ext = trimmed.slice(dotIdx);
  return `${stem}_p${pageNumber}${ext}`;
}
