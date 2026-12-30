import { normalizePaymentTermValue, normalizeValidDaysValue, parseQtyValue } from './quotationMath.ts';
import { sortQuotationsForHistory } from './quotationSort.ts';
import type { BackorderItem, QuotationItem, QuotationRecord } from './types.ts';

export interface CustomerItemPriceHistoryEntry {
  quoteNumber: string;
  date: string;
  qty: number;
  unit: string;
  basePrice: number;
  customPrice: number;
  customDiscount: string;
  itemDiscVal: number;
  statusMode: QuotationItem['statusMode'];
  includeCash: boolean;
  cashPercent: string;
  note: string;
}

export interface SelectedCopyItem {
  item: QuotationItem;
  qty: number;
}

export function normalizeItemCodeKey(code: string | undefined | null): string {
  const cleaned = String(code || '').trim().toLowerCase();
  if (!cleaned || cleaned === '-') return '';
  return cleaned;
}

export function findCustomerPriceHistoryByCode(
  quotations: readonly QuotationRecord[],
  customerId: string,
  customerName: string,
  options?: {
    excludeQuoteNumber?: string;
    maxEntriesPerItem?: number;
  }
): Map<string, CustomerItemPriceHistoryEntry[]> {
  const map = new Map<string, CustomerItemPriceHistoryEntry[]>();
  const normId = String(customerId || '').trim().toLowerCase();
  const normName = String(customerName || '').trim().toLowerCase();
  if (!normId && !normName) return map;

  const excludeQuote = String(options?.excludeQuoteNumber || '').trim().toLowerCase();
  const maxEntries = Math.max(1, options?.maxEntriesPerItem ?? 5);

  const matchingQuotes = sortQuotationsForHistory(quotations, 'newest').filter((q) => {
    if (excludeQuote && q.quoteNumber.trim().toLowerCase() === excludeQuote) return false;
    const qId = String(q.customerId || '').trim().toLowerCase();
    const qName = String(q.customerName || '').trim().toLowerCase();
    return Boolean((normId && qId === normId) || (normName && qName.includes(normName)));
  });

  for (const q of matchingQuotes) {
    for (const it of q.items || []) {
      const codeKey = normalizeItemCodeKey(it.code);
      if (!codeKey) continue;
      const bucket = map.get(codeKey) || [];
      if (bucket.length >= maxEntries) continue;
      bucket.push({
        quoteNumber: q.quoteNumber,
        date: q.date,
        qty: parseQtyValue(it.qty),
        unit: String(it.unit || 'ชิ้น'),
        basePrice: Number(it.basePrice) || 0,
        customPrice: Number(it.customPrice) || 0,
        customDiscount: String(it.customDiscount || '0%').trim() || '0%',
        itemDiscVal: Number(it.itemDiscVal) || 0,
        statusMode: it.statusMode === 'free' || it.statusMode === 'dash' ? it.statusMode : 'normal',
        includeCash: Boolean(it.includeCash),
        cashPercent: String(it.cashPercent || '0%').trim() || '0%',
        note: String(it.note || '-'),
      });
      map.set(codeKey, bucket);
    }
  }

  return map;
}

export function buildQuotationDraftFieldsFromSelection(
  record: QuotationRecord,
  selected: readonly SelectedCopyItem[],
  meta: {
    quoteNumber: string;
    date: string;
    salesContact?: string;
    salesPhone?: string;
  }
) {
  const now = Date.now();
  const copiedItems: QuotationItem[] = selected.map(({ item, qty }, idx) => ({
    ...item,
    id: `dup-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    qty: parseQtyValue(qty > 0 ? qty : item.qty),
  }));

  return {
    quoteNumber: meta.quoteNumber,
    date: meta.date,
    customerId: record.customerId,
    customerName: record.customerName,
    customerBranch: record.customerBranch || '',
    customerAddress: record.customerAddress,
    customerTaxId: record.customerTaxId,
    customerContact: record.customerContact,
    customerShipping: record.customerShipping,
    validDays: normalizeValidDaysValue(record.validDays || '30'),
    paymentTerm: normalizePaymentTermValue(record.paymentTerm),
    salesContact: String(meta.salesContact || '').trim(),
    salesPhone: String(meta.salesPhone || '').trim(),
    note: record.note || '',
    internalNote: record.internalNote || '',
    includeVat: Boolean(record.includeVat),
    items: copiedItems,
  };
}

export function buildBackorderDraftFieldsFromSelection(
  record: QuotationRecord,
  selected: readonly SelectedCopyItem[],
  meta: {
    date: string;
    poNumber?: string;
  }
) {
  const now = Date.now();
  const copiedItems: BackorderItem[] = selected.map(({ item, qty }, idx) => ({
    ...item,
    id: `bo-from-qt-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    qty: parseQtyValue(qty > 0 ? qty : item.qty),
    deliveryDate: meta.date,
  }));

  return {
    id: undefined,
    date: meta.date,
    poNumber: String(meta.poNumber || '').trim(),
    customerId: record.customerId || '',
    customerName: record.customerName || '',
    customerBranch: record.customerBranch || '',
    customerAddress: record.customerAddress || '',
    customerShipping: record.customerShipping || '',
    note: record.note || '',
    items: copiedItems,
  };
}

/**
 * Merges incoming quotation records while preserving existing local `internalNote`
 * ONLY when an incoming record omits the `internalNote` property altogether
 * (e.g., coming from an older deployed Apps Script or a Sheet missing the column).
 * When an incoming record explicitly includes `internalNote: ''`, clearing propagates cleanly.
 */
export function mergeQuotationsPreservingOmittedInternalNote(
  existing: readonly QuotationRecord[],
  incoming: readonly QuotationRecord[]
): QuotationRecord[] {
  if (existing.length === 0 || incoming.length === 0) return [...incoming];
  const existingByNumber = new Map<string, string>();
  for (const q of existing) {
    const key = String(q.quoteNumber || '').trim();
    if (key && typeof q.internalNote === 'string' && q.internalNote !== '') {
      existingByNumber.set(key, q.internalNote);
    }
  }
  if (existingByNumber.size === 0) return [...incoming];
  return incoming.map((q) => {
    if (Object.prototype.hasOwnProperty.call(q, 'internalNote')) {
      return q;
    }
    const key = String(q.quoteNumber || '').trim();
    const preserved = existingByNumber.get(key);
    return preserved !== undefined ? { ...q, internalNote: preserved } : q;
  });
}

export interface FilteredCustomerPastQuotation {
  quotation: QuotationRecord;
  matchedItems: QuotationItem[];
  matchedByHeader: boolean;
}

export interface FilterCustomerPastQuotationsResult {
  entries: FilteredCustomerPastQuotation[];
  totalMatchedItems: number;
}

/**
 * Filters a customer's past quotations by multi-token search query across
 * product code, product name, unit, price, discount, item note, quote number,
 * date, and quotation notes.
 */
export function filterCustomerPastQuotations(
  quotations: readonly QuotationRecord[],
  rawQuery: string
): FilterCustomerPastQuotationsResult {
  const normalized = String(rawQuery || '').trim().toLowerCase();
  const terms = normalized ? normalized.split(/\s+/).filter(Boolean) : [];

  if (terms.length === 0) {
    let totalItems = 0;
    const entries = quotations.map((q) => {
      const items = q.items || [];
      totalItems += items.length;
      return {
        quotation: q,
        matchedItems: items,
        matchedByHeader: false,
      };
    });
    return { entries, totalMatchedItems: totalItems };
  }

  const entries: FilteredCustomerPastQuotation[] = [];
  let totalMatchedItems = 0;

  for (const q of quotations) {
    const items = q.items || [];
    const headerText = [
      q.quoteNumber,
      q.date,
      q.customerId,
      q.customerName,
      q.note,
      q.internalNote,
      q.grandTotal !== undefined ? String(q.grandTotal) : '',
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    const matchedItems: QuotationItem[] = [];
    for (const it of items) {
      const itemText = [
        it.code,
        it.name,
        it.unit,
        it.customPrice !== undefined ? String(it.customPrice) : '',
        it.basePrice !== undefined ? String(it.basePrice) : '',
        it.customDiscount,
        it.note,
        q.quoteNumber,
        q.date,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      if (terms.every((term) => itemText.includes(term))) {
        matchedItems.push(it);
      }
    }

    if (matchedItems.length > 0) {
      totalMatchedItems += matchedItems.length;
      entries.push({
        quotation: q,
        matchedItems,
        matchedByHeader: false,
      });
      continue;
    }

    if (terms.every((term) => headerText.includes(term))) {
      totalMatchedItems += items.length;
      entries.push({
        quotation: q,
        matchedItems: items,
        matchedByHeader: true,
      });
    }
  }

  return { entries, totalMatchedItems };
}
