import { parseThaiOrIsoDate } from './quotationMath.ts';
import type { QuotationRecord } from './types.ts';

export type QuotationSortOrder = 'newest' | 'oldest';

export interface ParsedQuotationSequence {
  year: number;
  month: number;
  seq: number;
}

export function parseQuotationSequence(
  quoteNumber: string
): ParsedQuotationSequence | null {
  const raw = String(quoteNumber || '').trim();
  const match = raw.match(/^QT(\d{2})(\d{2})(\d+)$/i);
  if (!match) return null;
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const seq = parseInt(match[3], 10);
  if (
    Number.isNaN(year) ||
    Number.isNaN(month) ||
    Number.isNaN(seq) ||
    month < 1 ||
    month > 12
  ) {
    return null;
  }
  return { year, month, seq };
}

function extractRowHint(q: QuotationRecord): number | null {
  const maybeRow = (q as QuotationRecord & { _rowNum?: unknown })._rowNum;
  if (typeof maybeRow === 'number' && Number.isFinite(maybeRow) && maybeRow > 0) {
    return maybeRow;
  }
  const m = String(q.quoteNumber || '').trim().match(/^QT-ROW-(\d+)$/i);
  if (m) {
    const n = parseInt(m[1], 10);
    if (!Number.isNaN(n)) return n;
  }
  return null;
}

/**
 * Compares two QuotationRecords by creation recency (returns > 0 if `a` is newer than `b`).
 * Kept purely in-memory for AI Studio and GAS display so Google Sheets rows can stay
 * in fast append order without extra sheet writes or row-shifting operations.
 */
export function compareQuotationsByCreatedRecency(
  a: QuotationRecord,
  b: QuotationRecord
): number {
  const seqA = parseQuotationSequence(a.quoteNumber);
  const seqB = parseQuotationSequence(b.quoteNumber);

  if (seqA && seqB) {
    if (seqA.year !== seqB.year) return seqA.year - seqB.year;
    if (seqA.month !== seqB.month) return seqA.month - seqB.month;
    if (seqA.seq !== seqB.seq) return seqA.seq - seqB.seq;
  }

  const dateA = parseThaiOrIsoDate(a.date)?.getTime() ?? null;
  const dateB = parseThaiOrIsoDate(b.date)?.getTime() ?? null;
  if (dateA !== null && dateB !== null && dateA !== dateB) {
    return dateA - dateB;
  }

  const updatedA = Date.parse(a.updatedAt || '');
  const updatedB = Date.parse(b.updatedAt || '');
  if (
    Number.isFinite(updatedA) &&
    Number.isFinite(updatedB) &&
    updatedA !== updatedB
  ) {
    return updatedA - updatedB;
  }

  const rowA = extractRowHint(a);
  const rowB = extractRowHint(b);
  if (rowA !== null && rowB !== null && rowA !== rowB) {
    return rowA - rowB;
  }

  return String(a.quoteNumber || '').localeCompare(
    String(b.quoteNumber || ''),
    undefined,
    { numeric: true, sensitivity: 'base' }
  );
}

export function sortQuotationsForHistory(
  quotations: readonly QuotationRecord[],
  order: QuotationSortOrder = 'newest'
): QuotationRecord[] {
  const indexed = quotations.map((item, idx) => ({ item, idx }));
  indexed.sort((a, b) => {
    const cmp = compareQuotationsByCreatedRecency(a.item, b.item);
    if (cmp !== 0) {
      return order === 'newest' ? -cmp : cmp;
    }
    return order === 'newest' ? a.idx - b.idx : b.idx - a.idx;
  });
  return indexed.map((entry) => entry.item);
}
