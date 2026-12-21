import type { BackorderRecord } from '../shared/types';
import {
  buildBackorderId,
  computeBackorderGrandTotal,
  getTodayIsoDate,
  toIsoDateInputValue,
} from '../shared/backorderUtils';
import {
  normalizeCashPercentColumn,
  normalizeDiscountColumn,
  parseQtyValue,
} from '../shared/quotationMath';

const BACKORDER_FALLBACK_PREFIX = 'sskBackordersFallback:';

function getStorageKey(username?: string): string {
  const clean = String(username || 'default').trim().toLowerCase() || 'default';
  return `${BACKORDER_FALLBACK_PREFIX}${clean}`;
}

export function isEndpointNotFoundError(message: string, status?: number): boolean {
  const msg = String(message || '').toLowerCase();
  if (status === 404 && (msg.includes('endpoint') || msg.includes('ไม่พบ'))) {
    return true;
  }
  return msg.includes('ไม่พบ endpoint') || msg.includes('endpoint not found');
}

export function loadFallbackBackorders(username?: string): BackorderRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getStorageKey(username));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BackorderRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveFallbackBackorders(list: BackorderRecord[], username?: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (list.length === 0) {
      window.localStorage.removeItem(getStorageKey(username));
    } else {
      window.localStorage.setItem(getStorageKey(username), JSON.stringify(list));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function clearFallbackBackorders(username?: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(getStorageKey(username));
  } catch {
    // ignore
  }
}

export function upsertFallbackBackorder(
  input: Partial<BackorderRecord>,
  username: string
): { backorder: BackorderRecord; backorders: BackorderRecord[] } {
  const existing = loadFallbackBackorders(username);
  const requestedId = String(input.id || '').trim();
  const idx = requestedId ? existing.findIndex((b) => b.id === requestedId) : -1;
  const rawDate = String(input.date || '').trim();
  const normalizedDate = toIsoDateInputValue(rawDate) || rawDate || getTodayIsoDate();

  const items = Array.isArray(input.items)
    ? input.items.map((it, i) => ({
        ...it,
        id: String(it.id || `bo-item-${Date.now()}-${i + 1}`),
        productId: String(it.productId || it.id || `prod-${i + 1}`),
        code: String(it.code || '-').trim() || '-',
        name: String(it.name || '-').trim() || '-',
        pkg: String(it.pkg || '-').trim() || '-',
        unit: String(it.unit || 'ชิ้น').trim() || 'ชิ้น',
        basePrice: Math.max(0, Number(it.basePrice ?? it.customPrice) || 0),
        customPrice: Math.max(0, Number(it.customPrice) || 0),
        qty: parseQtyValue(it.qty ?? 1),
        customDiscount: normalizeDiscountColumn(it.customDiscount),
        itemDiscVal: Math.min(100, Math.max(0, Number(it.itemDiscVal) || 0)),
        statusMode:
          it.statusMode === 'free' || it.statusMode === 'dash' ? it.statusMode : ('normal' as const),
        includeCash: Boolean(it.includeCash),
        cashPercent: normalizeCashPercentColumn(it.cashPercent),
        note: String(it.note || '-').trim() || '-',
        deliveryDate:
          toIsoDateInputValue(String(it.deliveryDate || '').trim()) ||
          String(it.deliveryDate || '').trim() ||
          normalizedDate,
      }))
    : [];

  const record: BackorderRecord = {
    id: idx >= 0 ? existing[idx].id : requestedId || buildBackorderId(),
    date: normalizedDate,
    poNumber: String(input.poNumber || '').trim(),
    customerId: String(input.customerId || '').trim(),
    customerName: String(input.customerName || '').trim(),
    ...(String(input.customerBranch || '').trim()
      ? { customerBranch: String(input.customerBranch || '').trim() }
      : {}),
    customerAddress: String(input.customerAddress || '').trim(),
    customerShipping: String(input.customerShipping || '').trim(),
    grandTotal: computeBackorderGrandTotal(items),
    items,
    note: String(input.note || '').trim(),
    status: String(input.status || '').trim() || 'ค้างส่ง',
    updatedBy: username,
    updatedAt: new Date().toISOString(),
  };

  const next = idx >= 0
    ? existing.map((b, i) => (i === idx ? record : b))
    : [record, ...existing];
  saveFallbackBackorders(next, username);
  return { backorder: record, backorders: next };
}

export function deleteFallbackBackorder(id: string, username: string): BackorderRecord[] {
  const existing = loadFallbackBackorders(username);
  const next = existing.filter((b) => b.id !== id);
  saveFallbackBackorders(next, username);
  return next;
}

export function mergeBackordersWithFallback(
  remoteBackorders: BackorderRecord[] | undefined,
  username?: string
): BackorderRecord[] {
  const local = loadFallbackBackorders(username);
  if (!Array.isArray(remoteBackorders) || remoteBackorders.length === 0) {
    return local;
  }
  if (local.length === 0) return remoteBackorders;
  const byId = new Map<string, BackorderRecord>();
  for (const r of remoteBackorders) byId.set(r.id, r);
  for (const l of local) {
    if (!byId.has(l.id)) byId.set(l.id, l);
  }
  return Array.from(byId.values());
}
