import {
  normalizeCashPercentColumn,
  normalizeDiscountColumn,
  normalizePaymentTermValue,
  normalizeValidDaysValue,
  parseQtyValue,
} from './quotationMath.ts';
import type { QuotationDraft, QuotationItem } from './types.ts';

export type ProductNoteAlertKind = 'out-of-stock' | 'important';

export interface ProductNoteAlert {
  kind: ProductNoteAlertKind;
  rawNote: string;
  badgeTh: string;
  badgeEn: string;
  messageTh: string;
  messageEn: string;
}

const OUT_OF_STOCK_PATTERN =
  /ของหมด|สินค้าหมด|หมดชั่วคราว|ของขาด|สินค้าขาด|รอของเข้า|เลิกขาย|out\s*of\s*stock|discontinued/i;

const IMPORTANT_NOTE_PATTERN =
  /ไม่รับเปลี่ยน|ไม่รับคืน|งดเปลี่ยน|งดคืน|ห้ามคืน|ไชต์พิเศษ|ไซส์พิเศษ|เช็คราคา|สั่งทำ|สั่งพิเศษ|ขั้นต่ำ|ขั่นต่ำ|ต่ำกว่า\s*\d+|ราคา\s*:|ต้องมัดจำ|มัดจำ|ตัวโชว์|มีตำหนิ|โล๊ะสต็อก|หมดอายุ|ใกล้หมด/i;

/**
 * Detects out-of-stock and important commercial/handling product notes
 * so sales reps receive a non-blocking orange warning immediately upon selecting
 * or reviewing the item in a quotation.
 */
export function detectProductNoteAlert(
  note: string | undefined | null
): ProductNoteAlert | null {
  const raw = String(note ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw || raw === '-') return null;

  const isStandaloneOut = raw === 'หมด';
  if (isStandaloneOut || OUT_OF_STOCK_PATTERN.test(raw)) {
    return {
      kind: 'out-of-stock',
      rawNote: raw,
      badgeTh: raw,
      badgeEn: raw,
      messageTh: `หมายเหตุสินค้า "${raw}" — กรุณาตรวจสอบสต็อกก่อนยืนยัน (ยังกรอกรายการต่อได้)`,
      messageEn: `Stock warning "${raw}" — please verify stock before confirming (non-blocking)`,
    };
  }

  if (IMPORTANT_NOTE_PATTERN.test(raw)) {
    return {
      kind: 'important',
      rawNote: raw,
      badgeTh: raw,
      badgeEn: raw,
      messageTh: `หมายเหตุสำคัญ: "${raw}" (ยังสามารถกรอกและบันทึกต่อได้)`,
      messageEn: `Important product note: "${raw}" (you can continue editing)`,
    };
  }

  return null;
}

export interface StoredQuotationDraftRecord {
  version: 1;
  username: string;
  isEditingQuotation: boolean;
  draft: QuotationDraft;
  savedAt: string;
}

const DRAFT_STORAGE_PREFIX = 'sskQuotationDraft:';

export function buildQuotationDraftStorageKey(username: string): string {
  const normalized = String(username || '').trim().toLowerCase();
  return `${DRAFT_STORAGE_PREFIX}${normalized || 'default'}`;
}

export function hasMeaningfulQuotationDraft(
  draft: QuotationDraft | null | undefined,
  isEditingQuotation = false
): boolean {
  if (!draft) return false;
  if (isEditingQuotation) return true;
  if (Array.isArray(draft.items) && draft.items.length > 0) return true;
  return Boolean(
    String(draft.customerId || '').trim() ||
      String(draft.customerName || '').trim() ||
      String(draft.customerBranch || '').trim() ||
      String(draft.customerAddress || '').trim() ||
      String(draft.customerTaxId || '').trim() ||
      String(draft.customerContact || '').trim() ||
      String(draft.customerShipping || '').trim() ||
      String(draft.note || '').trim() ||
      String(draft.internalNote || '').trim()
  );
}

function sanitizeDraftItem(raw: unknown, idx: number): QuotationItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const it = raw as Record<string, unknown>;
  const name = String(it.name ?? '').trim();
  const code = String(it.code ?? '').trim();
  if (!name && !code) return null;

  const statusMode: QuotationItem['statusMode'] =
    it.statusMode === 'free' || it.statusMode === 'dash' ? it.statusMode : 'normal';
  const basePrice = Math.max(0, Number(it.basePrice) || 0);
  const customPriceRaw = Number(it.customPrice);
  const customPrice = Number.isFinite(customPriceRaw)
    ? Math.max(0, customPriceRaw)
    : basePrice;

  return {
    id: String(it.id || `restored-${idx + 1}`),
    productId: String(it.productId || it.id || `prod-${idx + 1}`),
    code: code || '-',
    name: name || code || '-',
    pkg: String(it.pkg || '-'),
    unit: String(it.unit || 'ชิ้น'),
    basePrice,
    customPrice,
    qty: parseQtyValue(it.qty ?? 1),
    customDiscount: normalizeDiscountColumn(
      typeof it.customDiscount === 'string' || typeof it.customDiscount === 'number'
        ? String(it.customDiscount)
        : '0%'
    ),
    itemDiscVal: Math.min(100, Math.max(0, Number(it.itemDiscVal) || 0)),
    statusMode,
    includeCash: Boolean(it.includeCash),
    cashPercent: normalizeCashPercentColumn(
      typeof it.cashPercent === 'string' || typeof it.cashPercent === 'number'
        ? String(it.cashPercent)
        : '3%'
    ),
    note: String(it.note || '-'),
  };
}

export function sanitizeRestoredQuotationDraft(
  raw: unknown
): StoredQuotationDraftRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (!rec.draft || typeof rec.draft !== 'object') return null;
  const d = rec.draft as Record<string, unknown>;

  const rawItems = Array.isArray(d.items) ? d.items : [];
  const items: QuotationItem[] = [];
  for (let i = 0; i < rawItems.length; i += 1) {
    const clean = sanitizeDraftItem(rawItems[i], i);
    if (clean) items.push(clean);
  }

  const draft: QuotationDraft = {
    quoteNumber: String(d.quoteNumber || '').trim(),
    date: String(d.date || '').trim(),
    customerId: String(d.customerId || ''),
    customerName: String(d.customerName || ''),
    customerBranch: String(d.customerBranch || ''),
    customerAddress: String(d.customerAddress || ''),
    customerTaxId: String(d.customerTaxId || ''),
    customerContact: String(d.customerContact || ''),
    customerShipping: String(d.customerShipping || ''),
    validDays: normalizeValidDaysValue(String(d.validDays || '30')),
    paymentTerm: normalizePaymentTermValue(String(d.paymentTerm || '30')),
    salesContact: typeof d.salesContact === 'string' ? d.salesContact : '',
    salesPhone: typeof d.salesPhone === 'string' ? d.salesPhone : '',
    note: String(d.note || ''),
    internalNote: String(d.internalNote || ''),
    includeVat: Boolean(d.includeVat),
    items,
  };

  const isEditingQuotation = Boolean(rec.isEditingQuotation);
  if (!hasMeaningfulQuotationDraft(draft, isEditingQuotation)) {
    return null;
  }

  return {
    version: 1,
    username: String(rec.username || '').trim(),
    isEditingQuotation,
    draft,
    savedAt:
      typeof rec.savedAt === 'string' && rec.savedAt.trim()
        ? rec.savedAt
        : new Date().toISOString(),
  };
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export function saveQuotationDraftToStorage(
  storage: StorageLike | null | undefined,
  username: string,
  draft: QuotationDraft,
  isEditingQuotation: boolean,
  nowIso: string = new Date().toISOString()
): StoredQuotationDraftRecord | null {
  if (!storage || !String(username || '').trim()) return null;
  const key = buildQuotationDraftStorageKey(username);
  if (!hasMeaningfulQuotationDraft(draft, isEditingQuotation)) {
    try {
      storage.removeItem(key);
    } catch {
      // ignore storage errors
    }
    return null;
  }

  const record: StoredQuotationDraftRecord = {
    version: 1,
    username: String(username).trim(),
    isEditingQuotation: Boolean(isEditingQuotation),
    draft: {
      ...draft,
      internalNote: draft.internalNote || '',
      items: draft.items.map((it) => ({ ...it })),
    },
    savedAt: nowIso,
  };

  try {
    storage.setItem(key, JSON.stringify(record));
    return record;
  } catch {
    return null;
  }
}

export function loadQuotationDraftFromStorage(
  storage: StorageLike | null | undefined,
  username: string
): StoredQuotationDraftRecord | null {
  if (!storage || !String(username || '').trim()) return null;
  const key = buildQuotationDraftStorageKey(username);
  try {
    const rawText = storage.getItem(key);
    if (!rawText) return null;
    const parsed = JSON.parse(rawText) as unknown;
    const clean = sanitizeRestoredQuotationDraft(parsed);
    if (!clean) {
      storage.removeItem(key);
      return null;
    }
    return clean;
  } catch {
    return null;
  }
}

export function clearQuotationDraftFromStorage(
  storage: StorageLike | null | undefined,
  username: string
): void {
  if (!storage || !String(username || '').trim()) return;
  try {
    storage.removeItem(buildQuotationDraftStorageKey(username));
  } catch {
    // ignore storage errors
  }
}
