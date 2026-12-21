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
  return role === 'Super Admin' || role === 'Admin' || role === 'Users';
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
