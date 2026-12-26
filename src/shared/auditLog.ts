import {
  calculateQuotationLine,
  normalizeCashPercentColumn,
  normalizeDiscountColumn,
  normalizePaymentTermValue,
} from './quotationMath.ts';
import type {
  AuditLogCategory,
  AuditLogEntry,
  AuditLogItemSummary,
  BackorderItem,
  BackorderRecord,
  Customer,
  Product,
  QuotationItem,
  QuotationRecord,
  UserRole,
} from './types.ts';

export const MAX_AUDIT_LOG_ENTRIES = 20000;

export function canViewAuditLogs(role?: UserRole | string | null): boolean {
  return role === 'Super Admin' || role === 'Admin' || role === 'Sale';
}

export function canDeleteAuditLogs(role?: UserRole | string | null): boolean {
  return role === 'Super Admin';
}

export function shouldShowAuditLogActor(
  entry: Pick<AuditLogEntry, 'actorRole'>
): boolean {
  return entry.actorRole !== 'Super Admin';
}

export interface AuditActorInfo {
  username: string;
  name?: string;
  role?: UserRole;
}

function buildAuditId(prefix: string, suffix?: string | number): string {
  const extra = suffix !== undefined ? `-${suffix}` : '';
  return `audit-${prefix}-${Date.now()}${extra}-${Math.random().toString(36).slice(2, 7)}`;
}

export function sanitizeAuditItemSummary(
  items: readonly (QuotationItem | BackorderItem)[] | undefined,
  limit = 30
): AuditLogItemSummary[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  return items.slice(0, limit).map((it) => {
    const calc = calculateQuotationLine(it);
    return {
      code: String(it.code || '-').trim() || '-',
      name: String(it.name || '-').trim() || '-',
      qty: Number(it.qty) || 0,
      unit: String(it.unit || 'ชิ้น').trim() || 'ชิ้น',
      price: Number(it.customPrice) || 0,
      discount: String(it.customDiscount || '0%'),
      statusMode: it.statusMode || 'normal',
      lineTotal: Math.round(calc.lineTotal * 100) / 100,
    };
  });
}

export function formatPaymentTermDisplay(term: string | undefined | null): string {
  const normalized = normalizePaymentTermValue(term);
  if (normalized === 'เงินสด') return 'เงินสด';
  if (/^\d+$/.test(normalized)) return `${normalized} วัน`;
  return normalized || '30 วัน';
}

export function buildProductPriceAuditEntry(params: {
  before: Product;
  after: Product;
  actor: AuditActorInfo;
  createdAt?: string;
  idSuffix?: string | number;
}): AuditLogEntry | null {
  const { before, after, actor } = params;
  const beforePrice = Number(before.price) || 0;
  const afterPrice = Number(after.price) || 0;
  const beforeDiscount = normalizeDiscountColumn(before.discount);
  const afterDiscount = normalizeDiscountColumn(after.discount);
  const beforeCash = normalizeCashPercentColumn(before.cashPercent);
  const afterCash = normalizeCashPercentColumn(after.cashPercent);

  const priceChanged = Math.abs(beforePrice - afterPrice) > 0.001;
  const discountChanged = beforeDiscount !== afterDiscount;
  const cashChanged = beforeCash !== afterCash;
  if (!priceChanged && !discountChanged && !cashChanged) {
    return null;
  }

  const parts: string[] = [];
  if (priceChanged) {
    parts.push(`ราคา ${beforePrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} → ${afterPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ฿`);
  }
  if (discountChanged) {
    parts.push(`ส่วนลด ${beforeDiscount} → ${afterDiscount}`);
  }
  if (cashChanged) {
    parts.push(`เงินสด ${beforeCash} → ${afterCash}`);
  }

  return {
    id: buildAuditId('prod', params.idSuffix),
    category: 'product_price',
    action: 'updated',
    targetType: 'product',
    targetId: after.code || after.id,
    targetLabel: `[${after.code}] ${after.name}`,
    summary: `แก้ไข${parts.join(' · ')}`,
    actorUsername: actor.username,
    actorName: actor.name?.trim() || actor.username,
    actorRole: actor.role || 'Admin',
    before: {
      code: before.code,
      name: before.name,
      unit: before.unit,
      price: beforePrice,
      discount: beforeDiscount,
      cashPercent: beforeCash,
    },
    after: {
      code: after.code,
      name: after.name,
      unit: after.unit,
      price: afterPrice,
      discount: afterDiscount,
      cashPercent: afterCash,
    },
    createdAt: params.createdAt || new Date().toISOString(),
  };
}

export const MAX_SHEET_PRICE_AUDIT_BATCH = 1000;

export function buildProductPriceAuditEntriesFromSheetDiff(params: {
  beforeProducts: readonly Product[] | undefined;
  afterProducts: readonly Product[] | undefined;
  actor: AuditActorInfo;
  createdAt?: string;
  limit?: number;
}): AuditLogEntry[] {
  const beforeList = params.beforeProducts || [];
  const afterList = params.afterProducts || [];
  if (beforeList.length === 0 || afterList.length === 0) return [];

  const beforeByCode = new Map<string, Product>();
  const duplicateCodes = new Set<string>();
  const beforeById = new Map<string, Product>();

  for (const prod of beforeList) {
    if (!prod) continue;
    const code = String(prod.code || '').trim();
    if (code && code !== '-') {
      if (beforeByCode.has(code)) {
        duplicateCodes.add(code);
        beforeByCode.delete(code);
      } else if (!duplicateCodes.has(code)) {
        beforeByCode.set(code, prod);
      }
    }
    const id = String(prod.id || '').trim();
    if (id) beforeById.set(id, prod);
  }

  const limit = params.limit ?? MAX_SHEET_PRICE_AUDIT_BATCH;
  const createdAt = params.createdAt || new Date().toISOString();
  const entries: AuditLogEntry[] = [];

  for (let i = 0; i < afterList.length; i++) {
    if (entries.length >= limit) break;
    const after = afterList[i];
    if (!after) continue;
    const code = String(after.code || '').trim();
    const id = String(after.id || '').trim();

    let before: Product | undefined;
    if (code && code !== '-' && !duplicateCodes.has(code)) {
      before = beforeByCode.get(code);
    } else if (id) {
      const candidate = beforeById.get(id);
      if (
        candidate &&
        String(candidate.code || '').trim() === code &&
        String(candidate.name || '').trim() === String(after.name || '').trim()
      ) {
        before = candidate;
      }
    }
    if (!before) continue;

    const entry = buildProductPriceAuditEntry({
      before,
      after,
      actor: params.actor,
      createdAt,
      idSuffix: i,
    });
    if (entry) entries.push(entry);
  }

  return entries;
}

export function buildPaymentTermAuditEntry(params: {
  targetType: 'quotation' | 'customer';
  targetId: string;
  targetLabel: string;
  beforeTerm: string | undefined | null;
  afterTerm: string | undefined | null;
  customerName?: string;
  quoteNumber?: string;
  ownerUsername?: string;
  createdBy?: string;
  actor: AuditActorInfo;
  createdAt?: string;
}): AuditLogEntry | null {
  const beforeNorm = normalizePaymentTermValue(params.beforeTerm);
  const afterNorm = normalizePaymentTermValue(params.afterTerm);
  if (beforeNorm === afterNorm) return null;

  const beforeLabel = formatPaymentTermDisplay(beforeNorm);
  const afterLabel = formatPaymentTermDisplay(afterNorm);
  const extraContext =
    params.targetType === 'customer' && params.quoteNumber
      ? ` (จากการบันทึก ${params.quoteNumber})`
      : '';

  return {
    id: buildAuditId('term'),
    category: 'payment_term',
    action: 'updated',
    targetType: params.targetType,
    targetId: params.targetId,
    targetLabel: params.targetLabel,
    summary: `เปลี่ยนเงื่อนไขชำระ ${beforeLabel} → ${afterLabel}${extraContext}`,
    actorUsername: params.actor.username,
    actorName: params.actor.name?.trim() || params.actor.username,
    actorRole: params.actor.role || 'Sale',
    before: {
      paymentTerm: beforeNorm,
      paymentTermLabel: beforeLabel,
      ...(params.customerName ? { customerName: params.customerName } : {}),
      ...(params.ownerUsername ? { ownerUsername: params.ownerUsername } : {}),
      ...(params.createdBy ? { createdBy: params.createdBy } : {}),
    },
    after: {
      paymentTerm: afterNorm,
      paymentTermLabel: afterLabel,
      ...(params.customerName ? { customerName: params.customerName } : {}),
      ...(params.quoteNumber ? { quoteNumber: params.quoteNumber } : {}),
      ...(params.ownerUsername ? { ownerUsername: params.ownerUsername } : {}),
      ...(params.createdBy ? { createdBy: params.createdBy } : {}),
    },
    createdAt: params.createdAt || new Date().toISOString(),
  };
}

export function buildQuotationDeleteAuditEntry(params: {
  quotation: QuotationRecord;
  actor: AuditActorInfo;
  createdAt?: string;
}): AuditLogEntry {
  const q = params.quotation;
  const itemsPreview = sanitizeAuditItemSummary(q.items);
  return {
    id: buildAuditId('qdel'),
    category: 'quotation_delete',
    action: 'deleted',
    targetType: 'quotation',
    targetId: q.quoteNumber,
    targetLabel: `${q.quoteNumber} · ${q.customerName}`,
    summary: `ลบใบเสนอราคา ${q.quoteNumber} (${q.customerName}) มูลค่า ${q.grandTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ฿`,
    actorUsername: params.actor.username,
    actorName: params.actor.name?.trim() || params.actor.username,
    actorRole: params.actor.role || 'Admin',
    before: {
      quoteNumber: q.quoteNumber,
      date: q.date,
      customerId: q.customerId,
      customerName: q.customerName,
      customerBranch: q.customerBranch || '',
      customerContact: q.customerContact,
      validDays: q.validDays,
      paymentTerm: q.paymentTerm,
      paymentTermLabel: formatPaymentTermDisplay(q.paymentTerm),
      includeVat: q.includeVat,
      grandTotal: q.grandTotal,
      itemsCount: Array.isArray(q.items) ? q.items.length : 0,
      note: q.note || '',
      salesContact: q.salesContact || '',
      ownerUsername: q.ownerUsername || '',
      createdBy: q.createdBy || '',
      updatedBy: q.updatedBy || '',
      updatedAt: q.updatedAt,
    },
    itemsPreview,
    createdAt: params.createdAt || new Date().toISOString(),
  };
}

export function buildBackorderDeleteAuditEntry(params: {
  backorder: BackorderRecord;
  actor: AuditActorInfo;
  createdAt?: string;
}): AuditLogEntry {
  const b = params.backorder;
  const itemsPreview = sanitizeAuditItemSummary(b.items);
  const poPart = b.poNumber ? ` (PO: ${b.poNumber})` : '';
  return {
    id: buildAuditId('bdel'),
    category: 'backorder_delete',
    action: 'deleted',
    targetType: 'backorder',
    targetId: b.id,
    targetLabel: `${b.customerName}${poPart}`,
    summary: `ลบรายการค้างส่ง ${b.customerName}${poPart} มูลค่า ${b.grandTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ฿`,
    actorUsername: params.actor.username,
    actorName: params.actor.name?.trim() || params.actor.username,
    actorRole: params.actor.role || 'Admin',
    before: {
      id: b.id,
      date: b.date,
      poNumber: b.poNumber,
      customerId: b.customerId,
      customerName: b.customerName,
      customerBranch: b.customerBranch || '',
      customerShipping: b.customerShipping,
      grandTotal: b.grandTotal,
      itemsCount: Array.isArray(b.items) ? b.items.length : 0,
      status: b.status || 'ค้างส่ง',
      note: b.note || '',
      imagesCount: Array.isArray(b.images) ? b.images.length : 0,
      ownerUsername: b.ownerUsername || '',
      updatedBy: b.updatedBy || '',
      updatedAt: b.updatedAt,
    },
    itemsPreview,
    createdAt: params.createdAt || new Date().toISOString(),
  };
}

export function mergeAuditLogs(
  existing: readonly AuditLogEntry[] | undefined,
  incoming: readonly AuditLogEntry[] | undefined,
  limit = MAX_AUDIT_LOG_ENTRIES
): AuditLogEntry[] {
  const byId = new Map<string, AuditLogEntry>();
  for (const item of existing || []) {
    if (item && item.id) byId.set(item.id, item);
  }
  for (const item of incoming || []) {
    if (item && item.id && !byId.has(item.id)) {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .slice(0, limit);
}

export function filterAuditLogs(
  logs: readonly AuditLogEntry[],
  options: {
    category?: 'all' | AuditLogCategory;
    query?: string;
  }
): AuditLogEntry[] {
  const cat = options.category || 'all';
  const kw = String(options.query || '').trim().toLowerCase();
  return logs.filter((entry) => {
    if (cat !== 'all' && entry.category !== cat) return false;
    if (!kw) return true;
    const showActor = shouldShowAuditLogActor(entry);
    const haystack = [
      entry.targetId,
      entry.targetLabel,
      entry.summary,
      ...(showActor ? [entry.actorUsername, entry.actorName, entry.actorRole] : []),
      entry.before ? JSON.stringify(entry.before) : '',
      entry.after ? JSON.stringify(entry.after) : '',
      ...(entry.itemsPreview || []).map((i) => `${i.code} ${i.name}`),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(kw);
  });
}

export function buildCustomerPaymentTermAuditEntry(params: {
  beforeCustomer: Customer;
  afterCustomer: Customer;
  quoteNumber?: string;
  actor: AuditActorInfo;
  createdAt?: string;
}): AuditLogEntry | null {
  return buildPaymentTermAuditEntry({
    targetType: 'customer',
    targetId: params.afterCustomer.code || params.afterCustomer.id,
    targetLabel: `[${params.afterCustomer.code}] ${params.afterCustomer.name}`,
    beforeTerm: params.beforeCustomer.paymentTerm,
    afterTerm: params.afterCustomer.paymentTerm,
    customerName: params.afterCustomer.name,
    quoteNumber: params.quoteNumber,
    ownerUsername: params.afterCustomer.ownerUsername || params.beforeCustomer.ownerUsername,
    actor: params.actor,
    createdAt: params.createdAt,
  });
}
