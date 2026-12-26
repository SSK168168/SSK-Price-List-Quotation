import { canViewBackorderRecords } from './backorderUtils.ts';
import { normalizeRoleName } from './quotationMath.ts';
import type {
  AuditLogEntry,
  BackorderRecord,
  Customer,
  QuotationRecord,
  RealtimeNotification,
  UserRole,
} from './types.ts';

export interface OwnershipActor {
  username: string;
  role: UserRole;
}

export function normalizeOwnerKey(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}

export function isPrivilegedRole(role?: UserRole | string | null): boolean {
  const normalized = normalizeRoleName(role);
  return normalized === 'Super Admin' || normalized === 'Admin';
}

export function isSaleRole(role?: UserRole | string | null): boolean {
  return normalizeRoleName(role) === 'Sale';
}

export function canDeleteNotificationsRole(role?: UserRole | string | null): boolean {
  return normalizeRoleName(role) === 'Super Admin';
}

export function canAssignCustomerOwners(role?: UserRole | string | null): boolean {
  return isPrivilegedRole(role);
}

/**
 * Matches an explicit customer reference ONLY by customerId/code or existing exact customer name lookup
 * when checking linked records — never invents or guesses ownership for unowned legacy records.
 */
export function resolveCustomerByReference(
  customers: readonly Customer[],
  ref: { customerId?: string | null; customerName?: string | null }
): Customer | undefined {
  const cid = normalizeOwnerKey(ref.customerId);
  if (cid) {
    const byIdOrCode = customers.find(
      (c) => normalizeOwnerKey(c.id) === cid || normalizeOwnerKey(c.code) === cid
    );
    if (byIdOrCode) return byIdOrCode;
  }
  const cname = normalizeOwnerKey(ref.customerName);
  if (cname) {
    return customers.find((c) => normalizeOwnerKey(c.name) === cname);
  }
  return undefined;
}

export function canViewCustomer(
  actor: OwnershipActor | null | undefined,
  customer: Pick<Customer, 'ownerUsername'>
): boolean {
  if (!actor || !normalizeOwnerKey(actor.username)) return false;
  if (isPrivilegedRole(actor.role)) return true;
  const ownerKey = normalizeOwnerKey(customer.ownerUsername);
  return Boolean(ownerKey) && ownerKey === normalizeOwnerKey(actor.username);
}

export function canEditCustomer(
  actor: OwnershipActor | null | undefined,
  customer: Pick<Customer, 'ownerUsername'>
): boolean {
  return canViewCustomer(actor, customer);
}

export function canDeleteCustomer(
  actor: OwnershipActor | null | undefined
): boolean {
  return Boolean(actor && isPrivilegedRole(actor.role));
}

export function resolveEffectiveQuotationOwner(
  quotation: Pick<QuotationRecord, 'ownerUsername' | 'customerId' | 'customerName'>,
  customers: readonly Customer[]
): string {
  const explicit = String(quotation.ownerUsername ?? '').trim();
  if (explicit) return explicit;
  const linked = resolveCustomerByReference(customers, quotation);
  return String(linked?.ownerUsername ?? '').trim();
}

export function canViewQuotation(
  actor: OwnershipActor | null | undefined,
  quotation: Pick<QuotationRecord, 'ownerUsername' | 'createdBy' | 'customerId' | 'customerName'>,
  customers: readonly Customer[] = []
): boolean {
  if (!actor || !normalizeOwnerKey(actor.username)) return false;
  if (isPrivilegedRole(actor.role)) return true;
  const actorKey = normalizeOwnerKey(actor.username);
  const creatorKey = normalizeOwnerKey(quotation.createdBy);
  if (creatorKey && creatorKey === actorKey) return true;
  const effectiveOwnerKey = normalizeOwnerKey(
    resolveEffectiveQuotationOwner(quotation, customers)
  );
  return Boolean(effectiveOwnerKey) && effectiveOwnerKey === actorKey;
}

export function canEditQuotation(
  actor: OwnershipActor | null | undefined,
  quotation: Pick<QuotationRecord, 'ownerUsername' | 'createdBy' | 'customerId' | 'customerName'>,
  customers: readonly Customer[] = []
): boolean {
  return canViewQuotation(actor, quotation, customers);
}

export function canDeleteQuotation(
  actor: OwnershipActor | null | undefined,
  quotation: Pick<QuotationRecord, 'ownerUsername' | 'createdBy' | 'customerId' | 'customerName'>,
  customers: readonly Customer[] = []
): boolean {
  if (!actor || !normalizeOwnerKey(actor.username)) return false;
  if (isPrivilegedRole(actor.role)) return true;
  return canViewQuotation(actor, quotation, customers);
}

export function resolveEffectiveBackorderOwner(
  backorder: Pick<BackorderRecord, 'ownerUsername' | 'customerId' | 'customerName'>,
  customers: readonly Customer[]
): string {
  const explicit = String(backorder.ownerUsername ?? '').trim();
  if (explicit) return explicit;
  const linked = resolveCustomerByReference(customers, backorder);
  return String(linked?.ownerUsername ?? '').trim();
}

export function canViewBackorder(
  actor: OwnershipActor | null | undefined,
  backorder: Pick<BackorderRecord, 'ownerUsername' | 'customerId' | 'customerName'>,
  customers: readonly Customer[] = []
): boolean {
  if (!actor || !normalizeOwnerKey(actor.username)) return false;
  if (!canViewBackorderRecords(actor.role)) return false;
  if (isPrivilegedRole(actor.role)) return true;
  const actorKey = normalizeOwnerKey(actor.username);
  const effectiveOwnerKey = normalizeOwnerKey(
    resolveEffectiveBackorderOwner(backorder, customers)
  );
  return Boolean(effectiveOwnerKey) && effectiveOwnerKey === actorKey;
}

function extractBracketTokens(text: string): string[] {
  const tokens: string[] = [];
  const regex = /\[([^\]]{1,60})\]/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    const clean = String(m[1] || '').trim();
    if (clean) tokens.push(clean);
  }
  return tokens;
}

export interface NotificationVisibilityContext {
  customers: readonly Customer[];
  quotations: readonly QuotationRecord[];
  backorders: readonly BackorderRecord[];
}

export function canViewNotification(
  actor: OwnershipActor | null | undefined,
  notification: Pick<
    RealtimeNotification,
    | 'category'
    | 'targetId'
    | 'title'
    | 'message'
    | 'actor'
    | 'targetOwnerUsername'
    | 'targetCreatedBy'
  >,
  context: NotificationVisibilityContext
): boolean {
  if (!actor || !normalizeOwnerKey(actor.username)) return false;
  if (isPrivilegedRole(actor.role)) return true;

  const cat = notification.category;
  if (cat === 'system' || cat === 'product') return true;
  if (cat === 'user') return false;

  const actorKey = normalizeOwnerKey(actor.username);
  const targetIdKey = normalizeOwnerKey(notification.targetId);
  const explicitOwnerKey = normalizeOwnerKey(notification.targetOwnerUsername);
  const explicitCreatorKey = normalizeOwnerKey(notification.targetCreatedBy);

  if (cat === 'customer') {
    const bracketCodes = extractBracketTokens(String(notification.message || ''));
    const matched = context.customers.find((c) => {
      if (targetIdKey && (normalizeOwnerKey(c.id) === targetIdKey || normalizeOwnerKey(c.code) === targetIdKey)) {
        return true;
      }
      if (bracketCodes.some((code) => normalizeOwnerKey(code) === normalizeOwnerKey(c.code))) {
        return true;
      }
      return false;
    });
    if (matched) return canViewCustomer(actor, matched);
    return Boolean(explicitOwnerKey) && explicitOwnerKey === actorKey;
  }

  if (cat === 'quotation') {
    const matched = context.quotations.find(
      (q) => targetIdKey && normalizeOwnerKey(q.quoteNumber) === targetIdKey
    );
    if (matched) return canViewQuotation(actor, matched, context.customers);
    return (
      (Boolean(explicitOwnerKey) && explicitOwnerKey === actorKey) ||
      (Boolean(explicitCreatorKey) && explicitCreatorKey === actorKey)
    );
  }

  if (cat === 'backorder') {
    const matched = context.backorders.find(
      (b) => targetIdKey && normalizeOwnerKey(b.id) === targetIdKey
    );
    if (matched) return canViewBackorder(actor, matched, context.customers);
    return Boolean(explicitOwnerKey) && explicitOwnerKey === actorKey;
  }

  return false;
}

export function canViewAuditLogEntry(
  actor: OwnershipActor | null | undefined,
  entry: AuditLogEntry,
  context: NotificationVisibilityContext
): boolean {
  if (!actor || !normalizeOwnerKey(actor.username)) return false;
  if (isPrivilegedRole(actor.role)) return true;

  if (entry.category === 'product_price') return true;
  const actorKey = normalizeOwnerKey(actor.username);

  if (entry.category === 'backorder_delete') {
    const beforeOwner = normalizeOwnerKey(entry.before?.ownerUsername);
    if (beforeOwner) return beforeOwner === actorKey;
    const matchedCust = resolveCustomerByReference(context.customers, {
      customerId: String(entry.before?.customerId || ''),
      customerName: String(entry.before?.customerName || ''),
    });
    return matchedCust ? canViewCustomer(actor, matchedCust) : false;
  }

  if (entry.category === 'payment_term' && entry.targetType === 'customer') {
    const targetIdKey = normalizeOwnerKey(entry.targetId);
    const matchedCust = context.customers.find(
      (c) => normalizeOwnerKey(c.code) === targetIdKey || normalizeOwnerKey(c.id) === targetIdKey
    );
    if (matchedCust) return canViewCustomer(actor, matchedCust);
    const beforeOwner = normalizeOwnerKey(entry.before?.ownerUsername);
    return Boolean(beforeOwner) && beforeOwner === actorKey;
  }

  if (entry.targetType === 'quotation' || entry.category === 'quotation_delete') {
    const targetIdKey = normalizeOwnerKey(entry.targetId);
    const matchedQuote = context.quotations.find(
      (q) => normalizeOwnerKey(q.quoteNumber) === targetIdKey
    );
    if (matchedQuote) return canViewQuotation(actor, matchedQuote, context.customers);

    const beforeOwner = normalizeOwnerKey(entry.before?.ownerUsername);
    const beforeCreator = normalizeOwnerKey(entry.before?.createdBy);
    if (beforeOwner || beforeCreator) {
      return beforeOwner === actorKey || beforeCreator === actorKey;
    }
    const matchedCust = resolveCustomerByReference(context.customers, {
      customerId: String(entry.before?.customerId || ''),
      customerName: String(entry.before?.customerName || ''),
    });
    if (matchedCust) return canViewCustomer(actor, matchedCust);
    return normalizeOwnerKey(entry.actorUsername) === actorKey;
  }

  return false;
}

export function filterCustomersForActor(
  actor: OwnershipActor | null | undefined,
  customers: readonly Customer[]
): Customer[] {
  if (!actor) return [];
  if (isPrivilegedRole(actor.role)) return [...customers];
  return customers.filter((c) => canViewCustomer(actor, c));
}

export function filterQuotationsForActor(
  actor: OwnershipActor | null | undefined,
  quotations: readonly QuotationRecord[],
  customers: readonly Customer[]
): QuotationRecord[] {
  if (!actor) return [];
  if (isPrivilegedRole(actor.role)) return [...quotations];
  return quotations.filter((q) => canViewQuotation(actor, q, customers));
}

export function filterBackordersForActor(
  actor: OwnershipActor | null | undefined,
  backorders: readonly BackorderRecord[],
  customers: readonly Customer[]
): BackorderRecord[] {
  if (!actor || !canViewBackorderRecords(actor.role)) return [];
  if (isPrivilegedRole(actor.role)) return [...backorders];
  return backorders.filter((b) => canViewBackorder(actor, b, customers));
}

export function filterNotificationsForActor(
  actor: OwnershipActor | null | undefined,
  notifications: readonly RealtimeNotification[],
  context: NotificationVisibilityContext
): RealtimeNotification[] {
  if (!actor) return [];
  if (isPrivilegedRole(actor.role)) return [...notifications];
  return notifications.filter((n) => canViewNotification(actor, n, context));
}

export function filterAuditLogsForActor(
  actor: OwnershipActor | null | undefined,
  auditLogs: readonly AuditLogEntry[],
  context: NotificationVisibilityContext
): AuditLogEntry[] {
  if (!actor) return [];
  if (isPrivilegedRole(actor.role)) return [...auditLogs];
  return auditLogs.filter((entry) => canViewAuditLogEntry(actor, entry, context));
}

export function doesRecordBelongToCustomer(
  record: { customerId?: string | null; customerName?: string | null },
  customer: Pick<Customer, 'id' | 'code' | 'name'>
): boolean {
  const recCid = normalizeOwnerKey(record.customerId);
  const custCode = normalizeOwnerKey(customer.code);
  const custId = normalizeOwnerKey(customer.id);
  if (recCid && ((custCode && recCid === custCode) || (custId && recCid === custId))) {
    return true;
  }
  if (!recCid) {
    const recCname = normalizeOwnerKey(record.customerName);
    const custName = normalizeOwnerKey(customer.name);
    if (recCname && custName && recCname === custName) {
      return true;
    }
  }
  return false;
}
