import type { Language } from './i18n.ts';
import {
  calculateQuotationLine,
  createQuotationItemFromProduct,
  parseThaiOrIsoDate,
} from './quotationMath.ts';
import type {
  BackorderItem,
  BackorderRecord,
  Customer,
  Product,
  UserRole,
} from './types.ts';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function canAccessBackorders(role?: UserRole | string | null): boolean {
  return role === 'Super Admin' || role === 'Admin';
}

export function canViewBackorderRecords(role?: UserRole | string | null): boolean {
  return role === 'Super Admin' || role === 'Admin' || role === 'Sale';
}

export function getTodayIsoDate(referenceDate: Date = new Date()): string {
  const year = referenceDate.getFullYear();
  const month = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const day = String(referenceDate.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseBackorderDateToLocalMidnightMs(dateStr?: string): number | null {
  const d = parseThaiOrIsoDate(String(dateStr || '').trim());
  if (!d) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function toIsoDateInputValue(dateStr?: string): string {
  const d = parseThaiOrIsoDate(String(dateStr || '').trim());
  if (!d) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatBackorderDateDisplay(
  dateStr?: string,
  lang: Language = 'th'
): string {
  const raw = String(dateStr || '').trim();
  if (!raw) return '-';
  const d = parseThaiOrIsoDate(raw);
  if (!d) return raw;
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = lang === 'en' ? d.getFullYear() : d.getFullYear() + 543;
  return `${day}/${month}/${year}`;
}

export function getDayDifferenceFromToday(
  dateStr?: string,
  referenceDate: Date = new Date()
): number | null {
  const targetMs = parseBackorderDateToLocalMidnightMs(dateStr);
  if (targetMs === null) return null;
  const todayMs = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  ).getTime();
  return Math.round((targetMs - todayMs) / MS_PER_DAY);
}

/**
 * Compares two dates by distance from real today (lowest |date - today| first).
 * Tie-breaker at equal distance: today/upcoming dates come before past dates,
 * then earlier chronological date, then newer updatedAt.
 */
export function compareDatesClosestToToday(
  dateA?: string,
  dateB?: string,
  referenceDate: Date = new Date(),
  fallbackUpdatedA?: string,
  fallbackUpdatedB?: string
): number {
  const msA = parseBackorderDateToLocalMidnightMs(dateA);
  const msB = parseBackorderDateToLocalMidnightMs(dateB);

  if (msA === null && msB !== null) return 1;
  if (msA !== null && msB === null) return -1;

  if (msA !== null && msB !== null && msA !== msB) {
    const todayMs = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate()
    ).getTime();
    const diffA = Math.abs(msA - todayMs);
    const diffB = Math.abs(msB - todayMs);
    if (diffA !== diffB) {
      return diffA - diffB;
    }
    const isUpcomingOrTodayA = msA >= todayMs ? 0 : 1;
    const isUpcomingOrTodayB = msB >= todayMs ? 0 : 1;
    if (isUpcomingOrTodayA !== isUpcomingOrTodayB) {
      return isUpcomingOrTodayA - isUpcomingOrTodayB;
    }
    return msA - msB;
  }

  const upA = Date.parse(fallbackUpdatedA || '');
  const upB = Date.parse(fallbackUpdatedB || '');
  if (Number.isFinite(upA) && Number.isFinite(upB) && upA !== upB) {
    return upB - upA;
  }
  return 0;
}

export function buildBackorderId(now: Date = new Date()): string {
  const yy = String(now.getFullYear() + 543).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `BO${yy}${mm}${dd}-${rand}`;
}

export function createBackorderItemFromProduct(
  product: Product,
  defaultDeliveryDate: string,
  qty = 1
): BackorderItem {
  const base = createQuotationItemFromProduct(product, '30', qty);
  return {
    ...base,
    deliveryDate: toIsoDateInputValue(defaultDeliveryDate) || defaultDeliveryDate,
  };
}

export function computeBackorderGrandTotal(items: readonly BackorderItem[]): number {
  const total = items.reduce((sum, item) => {
    const { lineTotal } = calculateQuotationLine(item);
    return sum + lineTotal;
  }, 0);
  return Math.round(total * 100) / 100;
}

/**
 * Extracts ONLY the 4 visible customer fields required on the Backorder screen:
 * Customer ID, Customer Name, Address, Shipping.
 */
export function pickVisibleCustomerFieldsForBackorder(
  customer?: Partial<Pick<Customer, 'code' | 'name' | 'address' | 'shipping'>> | null
): {
  customerId: string;
  customerName: string;
  customerAddress: string;
  customerShipping: string;
} {
  return {
    customerId: String(customer?.code || '').trim(),
    customerName: String(customer?.name || '').trim(),
    customerAddress: String(customer?.address || '').trim(),
    customerShipping: String(customer?.shipping || '').trim(),
  };
}

export interface FlattenedBackorderRow {
  rowKey: string;
  recordId: string;
  itemId: string;
  date: string;
  recordDate: string;
  poNumber: string;
  customerId: string;
  customerName: string;
  customerBranch?: string;
  customerAddress: string;
  customerShipping: string;
  note: string;
  status: string;
  updatedAt: string;
  updatedBy?: string;
  item: BackorderItem;
  lineNet: number;
  record: BackorderRecord;
}

export function flattenAndSortBackorderRows(
  records: readonly BackorderRecord[],
  referenceDate: Date = new Date()
): FlattenedBackorderRow[] {
  const rows: FlattenedBackorderRow[] = [];

  for (const record of records) {
    const items = Array.isArray(record.items) ? record.items : [];
    if (items.length === 0) {
      rows.push({
        rowKey: `${record.id}::empty`,
        recordId: record.id,
        itemId: 'empty',
        date: record.date,
        recordDate: record.date,
        poNumber: record.poNumber || '',
        customerId: record.customerId || '',
        customerName: record.customerName || '-',
        customerBranch: record.customerBranch || '',
        customerAddress: record.customerAddress || '',
        customerShipping: record.customerShipping || '',
        note: record.note || '',
        status: record.status || 'ค้างส่ง',
        updatedAt: record.updatedAt,
        updatedBy: record.updatedBy,
        item: {
          id: 'empty',
          productId: '-',
          code: '-',
          name: '-',
          pkg: '-',
          unit: '-',
          basePrice: 0,
          customPrice: 0,
          qty: 0,
          customDiscount: '0%',
          itemDiscVal: 0,
          statusMode: 'dash',
          includeCash: false,
          cashPercent: '0%',
          note: '-',
          deliveryDate: record.date,
        },
        lineNet: 0,
        record,
      });
      continue;
    }

    items.forEach((item, idx) => {
      const effectiveDate = String(item.deliveryDate || '').trim() || record.date;
      const { lineTotal } = calculateQuotationLine(item);
      rows.push({
        rowKey: `${record.id}::${item.id || idx}`,
        recordId: record.id,
        itemId: item.id || String(idx),
        date: effectiveDate,
        recordDate: record.date,
        poNumber: record.poNumber || '',
        customerId: record.customerId || '',
        customerName: record.customerName || '-',
        customerBranch: record.customerBranch || '',
        customerAddress: record.customerAddress || '',
        customerShipping: record.customerShipping || '',
        note: record.note || '',
        status: record.status || 'ค้างส่ง',
        updatedAt: record.updatedAt,
        updatedBy: record.updatedBy,
        item,
        lineNet: Math.round(lineTotal * 100) / 100,
        record,
      });
    });
  }

  rows.sort((a, b) => {
    const cmp = compareDatesClosestToToday(
      a.date,
      b.date,
      referenceDate,
      a.updatedAt,
      b.updatedAt
    );
    if (cmp !== 0) return cmp;
    const custCmp = a.customerName.localeCompare(b.customerName, 'th');
    if (custCmp !== 0) return custCmp;
    return a.rowKey.localeCompare(b.rowKey);
  });

  return rows;
}

export interface BackorderStoreGroup {
  storeKey: string;
  customerId: string;
  customerName: string;
  customerBranch?: string;
  customerAddress: string;
  customerShipping: string;
  closestDate: string;
  totalAmount: number;
  totalItems: number;
  recordCount: number;
  rows: FlattenedBackorderRow[];
  records: BackorderRecord[];
}

export function buildBackorderStoreKey(
  customerId?: string,
  customerName?: string
): string {
  const code = String(customerId || '').trim();
  if (code && code !== '-') {
    return `code:${code.toLowerCase()}`;
  }
  const name = String(customerName || '').trim().toLowerCase() || '-';
  return `name:${name}`;
}

export function groupBackordersByCustomer(
  records: readonly BackorderRecord[],
  referenceDate: Date = new Date()
): BackorderStoreGroup[] {
  const allRows = flattenAndSortBackorderRows(records, referenceDate);
  const groupMap = new Map<
    string,
    {
      storeKey: string;
      customerId: string;
      customerName: string;
      customerBranch: string;
      customerAddress: string;
      customerShipping: string;
      latestShippingUpdatedAt: number;
      rows: FlattenedBackorderRow[];
      recordsMap: Map<string, BackorderRecord>;
    }
  >();

  for (const row of allRows) {
    const key = buildBackorderStoreKey(row.customerId, row.customerName);
    let group = groupMap.get(key);
    const updatedMs = Date.parse(row.updatedAt || '') || 0;
    if (!group) {
      group = {
        storeKey: key,
        customerId: row.customerId,
        customerName: row.customerName,
        customerBranch: row.customerBranch || '',
        customerAddress: row.customerAddress,
        customerShipping: row.customerShipping,
        latestShippingUpdatedAt: updatedMs,
        rows: [],
        recordsMap: new Map(),
      };
      groupMap.set(key, group);
    } else {
      if (!group.customerId && row.customerId) group.customerId = row.customerId;
      if ((!group.customerName || group.customerName === '-') && row.customerName) {
        group.customerName = row.customerName;
      }
      if (!group.customerBranch && row.customerBranch) {
        group.customerBranch = row.customerBranch;
      }
      if (!group.customerAddress && row.customerAddress) {
        group.customerAddress = row.customerAddress;
      }
      if (row.customerShipping && updatedMs >= group.latestShippingUpdatedAt) {
        group.customerShipping = row.customerShipping;
        group.latestShippingUpdatedAt = updatedMs;
      }
    }

    group.rows.push(row);
    group.recordsMap.set(row.recordId, row.record);
  }

  const groups: BackorderStoreGroup[] = [];
  for (const g of groupMap.values()) {
    // rows are already sorted closest-to-today first
    const totalAmount =
      Math.round(g.rows.reduce((sum, r) => sum + r.lineNet, 0) * 100) / 100;
    const totalItems = g.rows.filter((r) => r.itemId !== 'empty').length;
    const recs = Array.from(g.recordsMap.values()).sort((a, b) =>
      compareDatesClosestToToday(a.date, b.date, referenceDate, a.updatedAt, b.updatedAt)
    );
    groups.push({
      storeKey: g.storeKey,
      customerId: g.customerId,
      customerName: g.customerName,
      customerBranch: g.customerBranch,
      customerAddress: g.customerAddress,
      customerShipping: g.customerShipping,
      closestDate: g.rows[0]?.date || recs[0]?.date || '',
      totalAmount,
      totalItems,
      recordCount: recs.length,
      rows: g.rows,
      records: recs,
    });
  }

  groups.sort((a, b) => {
    const cmp = compareDatesClosestToToday(
      a.closestDate,
      b.closestDate,
      referenceDate,
      a.records[0]?.updatedAt,
      b.records[0]?.updatedAt
    );
    if (cmp !== 0) return cmp;
    return a.customerName.localeCompare(b.customerName, 'th');
  });

  return groups;
}

export interface GroupedBackorderEntry {
  groupKey: string;
  storeKey: string;
  customerId: string;
  customerName: string;
  customerBranch?: string;
  customerAddress: string;
  customerShipping: string;
  closestDate: string;
  dates: string[];
  poNumbers: string[];
  notes: string[];
  rows: FlattenedBackorderRow[];
  records: BackorderRecord[];
  primaryRecord: BackorderRecord;
  primaryImage: string | null;
  allImages: string[];
  totalAmount: number;
  totalItems: number;
  isCombined: boolean;
  mergedReason: 'none' | 'date' | 'po' | 'both';
  updatedAt: string;
}

function normalizePoKey(po?: string): string {
  const trimmed = String(po || '').trim().toLowerCase();
  if (!trimmed || trimmed === '-') return '';
  return trimmed;
}

function normalizeDateKey(dateStr?: string): string {
  const trimmed = String(dateStr || '').trim();
  if (!trimmed || trimmed === '-') return '';
  return toIsoDateInputValue(trimmed) || trimmed.toLowerCase();
}

function extractValidImages(record: BackorderRecord): string[] {
  if (!Array.isArray(record.images) || record.images.length === 0) return [];
  const out: string[] = [];
  for (const raw of record.images) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(trimmed) || /^https?:\/\//i.test(trimmed)) {
      if (!out.includes(trimmed)) out.push(trimmed);
    }
  }
  return out;
}

/**
 * Groups flattened backorder rows into display entries where:
 * - Each entry displays 1 single image.
 * - Rows belonging to the same store that share the SAME delivery date
 *   OR the SAME PO number (transitively) are merged into 1 combined entry
 *   with a single image.
 * - Rows with different dates AND different (or empty) PO numbers remain separate.
 */
export function groupBackorderEntriesForDisplay(
  records: readonly BackorderRecord[],
  referenceDate: Date = new Date()
): GroupedBackorderEntry[] {
  const rows = flattenAndSortBackorderRows(records, referenceDate);
  if (rows.length === 0) return [];

  // Partition row indices by store so different customers never merge
  const indicesByStore = new Map<string, number[]>();
  rows.forEach((row, idx) => {
    const storeKey = buildBackorderStoreKey(row.customerId, row.customerName);
    const list = indicesByStore.get(storeKey);
    if (list) list.push(idx);
    else indicesByStore.set(storeKey, [idx]);
  });

  const groups: GroupedBackorderEntry[] = [];

  for (const [storeKey, indices] of indicesByStore.entries()) {
    const parent = indices.map((_, i) => i);
    const find = (i: number): number => {
      let root = i;
      while (parent[root] !== root) root = parent[root];
      let cur = i;
      while (parent[cur] !== root) {
        const next = parent[cur];
        parent[cur] = root;
        cur = next;
      }
      return root;
    };
    const union = (a: number, b: number) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent[rb] = ra;
    };

    const firstByDate = new Map<string, number>();
    const firstByPo = new Map<string, number>();

    indices.forEach((rowIdx, localIdx) => {
      const row = rows[rowIdx];
      const dateKey = normalizeDateKey(row.date);
      const poKey = normalizePoKey(row.poNumber);

      if (dateKey) {
        const prev = firstByDate.get(dateKey);
        if (prev !== undefined) union(prev, localIdx);
        else firstByDate.set(dateKey, localIdx);
      }
      if (poKey) {
        const prev = firstByPo.get(poKey);
        if (prev !== undefined) union(prev, localIdx);
        else firstByPo.set(poKey, localIdx);
      }
    });

    const buckets = new Map<number, FlattenedBackorderRow[]>();
    indices.forEach((rowIdx, localIdx) => {
      const root = find(localIdx);
      const bucket = buckets.get(root);
      if (bucket) bucket.push(rows[rowIdx]);
      else buckets.set(root, [rows[rowIdx]]);
    });

    for (const groupRows of buckets.values()) {
      // Rows are already sorted closest-to-today first
      const recordsMap = new Map<string, BackorderRecord>();
      let customerId = '';
      let customerName = '';
      let customerBranch = '';
      let customerAddress = '';
      let customerShipping = '';
      let latestShippingUpdatedAt = -1;
      let latestUpdatedAt = '';
      let latestUpdatedMs = -1;

      const dateSet = new Set<string>();
      const dates: string[] = [];
      const poSet = new Set<string>();
      const poNumbers: string[] = [];
      const noteSet = new Set<string>();
      const notes: string[] = [];

      let totalAmount = 0;
      let totalItems = 0;

      // Track whether merging happened due to matching date and/or matching PO
      const seenDateCounts = new Map<string, number>();
      const seenPoCounts = new Map<string, number>();

      for (const r of groupRows) {
        recordsMap.set(r.recordId, r.record);
        const upMs = Date.parse(r.updatedAt || '') || 0;
        if (upMs > latestUpdatedMs) {
          latestUpdatedMs = upMs;
          latestUpdatedAt = r.updatedAt || '';
        }
        if (!customerId && r.customerId) customerId = r.customerId;
        if ((!customerName || customerName === '-') && r.customerName) {
          customerName = r.customerName;
        }
        if (!customerBranch && r.customerBranch) customerBranch = r.customerBranch;
        if (!customerAddress && r.customerAddress) customerAddress = r.customerAddress;
        if (r.customerShipping && upMs >= latestShippingUpdatedAt) {
          customerShipping = r.customerShipping;
          latestShippingUpdatedAt = upMs;
        }

        const dateKey = normalizeDateKey(r.date);
        if (dateKey) {
          seenDateCounts.set(dateKey, (seenDateCounts.get(dateKey) || 0) + 1);
          if (!dateSet.has(dateKey)) {
            dateSet.add(dateKey);
            dates.push(r.date);
          }
        }

        const poRaw = String(r.poNumber || '').trim();
        const poKey = normalizePoKey(poRaw);
        if (poKey) {
          seenPoCounts.set(poKey, (seenPoCounts.get(poKey) || 0) + 1);
          if (!poSet.has(poKey)) {
            poSet.add(poKey);
            poNumbers.push(poRaw);
          }
        }

        const noteRaw = String(r.note || '').trim();
        if (noteRaw && noteRaw !== '-' && !noteSet.has(noteRaw)) {
          noteSet.add(noteRaw);
          notes.push(noteRaw);
        }

        totalAmount += r.lineNet;
        if (r.itemId !== 'empty') totalItems += 1;
      }

      const uniqueRecords = Array.from(recordsMap.values()).sort((a, b) => {
        const upA = Date.parse(a.updatedAt || '') || 0;
        const upB = Date.parse(b.updatedAt || '') || 0;
        if (upA !== upB) return upB - upA;
        return compareDatesClosestToToday(a.date, b.date, referenceDate);
      });

      // Prefer the newest record that actually has an image as primaryRecord,
      // and collect all unique valid images across merged records.
      let primaryRecord = uniqueRecords[0];
      let foundPrimary = false;
      const allImages: string[] = [];
      for (const rec of uniqueRecords) {
        const imgs = extractValidImages(rec);
        if (imgs.length > 0 && !foundPrimary) {
          primaryRecord = rec;
          foundPrimary = true;
        }
        for (const img of imgs) {
          if (!allImages.includes(img)) {
            allImages.push(img);
          }
        }
      }
      const primaryImage = allImages[0] ?? null;

      const hasSharedDate = Array.from(seenDateCounts.values()).some((c) => c > 1);
      const hasSharedPo = Array.from(seenPoCounts.values()).some((c) => c > 1);
      const mergedReason: 'none' | 'date' | 'po' | 'both' =
        hasSharedDate && hasSharedPo
          ? 'both'
          : hasSharedPo
            ? 'po'
            : hasSharedDate
              ? 'date'
              : 'none';

      const keyParts = [
        storeKey,
        dates.map(normalizeDateKey).filter(Boolean).sort().join(',') || 'nodate',
        poNumbers.map(normalizePoKey).filter(Boolean).sort().join(',') || 'nopo',
        groupRows.map((r) => r.rowKey).sort()[0] || 'row',
      ];

      groups.push({
        groupKey: keyParts.join('::'),
        storeKey,
        customerId,
        customerName: customerName || '-',
        ...(customerBranch ? { customerBranch } : {}),
        customerAddress,
        customerShipping,
        closestDate: groupRows[0]?.date || uniqueRecords[0]?.date || '',
        dates,
        poNumbers,
        notes,
        rows: groupRows,
        records: uniqueRecords,
        primaryRecord,
        primaryImage,
        allImages,
        totalAmount: Math.round(totalAmount * 100) / 100,
        totalItems,
        isCombined: groupRows.length > 1 || uniqueRecords.length > 1,
        mergedReason,
        updatedAt: latestUpdatedAt || primaryRecord.updatedAt || '',
      });
    }
  }

  groups.sort((a, b) => {
    const cmp = compareDatesClosestToToday(
      a.closestDate,
      b.closestDate,
      referenceDate,
      a.updatedAt,
      b.updatedAt
    );
    if (cmp !== 0) return cmp;
    const custCmp = a.customerName.localeCompare(b.customerName, 'th');
    if (custCmp !== 0) return custCmp;
    return a.groupKey.localeCompare(b.groupKey);
  });

  return groups;
}

