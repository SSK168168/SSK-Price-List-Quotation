import type { RealtimeNotification, UserRole } from './types.ts';

export function computeUnreadCount(
  notifications: readonly RealtimeNotification[],
  username: string | null | undefined
): number {
  if (!Array.isArray(notifications)) return 0;
  const key = String(username ?? '').trim().toLowerCase();
  if (!key) return 0;
  let count = 0;
  for (const n of notifications) {
    if (!n) continue;
    const readBy: readonly unknown[] = Array.isArray(n.readBy) ? n.readBy : [];
    if (!readBy.some((r) => typeof r === 'string' && r.trim().toLowerCase() === key)) {
      count += 1;
    }
  }
  return count;
}

export function extractNewUnreadNotifications(
  incoming: readonly RealtimeNotification[],
  seenIds: Set<string>,
  username: string | null | undefined,
  initialized: boolean
): RealtimeNotification[] {
  if (!Array.isArray(incoming)) return [];
  const key = String(username ?? '').trim().toLowerCase();
  const newlyArrived: RealtimeNotification[] = [];

  for (const n of incoming) {
    if (!n || typeof n.id !== 'string') continue;
    const alreadySeen = seenIds.has(n.id);
    seenIds.add(n.id);
    if (!initialized || alreadySeen || !key) continue;
    const readBy: readonly unknown[] = Array.isArray(n.readBy) ? n.readBy : [];
    const isRead = readBy.some((r) => typeof r === 'string' && r.trim().toLowerCase() === key);
    if (!isRead) {
      newlyArrived.push(n);
    }
  }

  return newlyArrived;
}

export function markNotificationsReadOptimistic(
  notifications: readonly RealtimeNotification[],
  username: string | null | undefined,
  notificationId?: string
): RealtimeNotification[] {
  if (!Array.isArray(notifications)) return [];
  const key = String(username ?? '').trim().toLowerCase();
  if (!key) return [...notifications];
  return notifications.map((n) => {
    if (!n) return n;
    if (notificationId && n.id !== notificationId) {
      return n;
    }
    const readBy: readonly string[] = Array.isArray(n.readBy) ? n.readBy : [];
    if (readBy.some((r) => typeof r === 'string' && r.trim().toLowerCase() === key)) {
      return n;
    }
    return {
      ...n,
      readBy: [...readBy, key],
    };
  });
}

export function formatDocumentTitleWithBadge(
  baseTitle: string,
  unreadCount: number
): string {
  const cleanBase = String(baseTitle || '').replace(/^\(\d+\+?\)\s*/, '').trim();
  const count = Math.max(0, Math.floor(Number(unreadCount) || 0));
  if (count <= 0) return cleanBase;
  const label = count > 99 ? '99+' : String(count);
  return `(${label}) ${cleanBase}`;
}

export interface BadgeNavigatorLike {
  setAppBadge?: (contents?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
}

export async function syncAppBadgeSafe(
  unreadCount: number,
  nav: BadgeNavigatorLike | undefined = typeof navigator !== 'undefined'
    ? (navigator as unknown as BadgeNavigatorLike)
    : undefined
): Promise<void> {
  if (!nav) return;
  const count = Math.max(0, Math.floor(Number(unreadCount) || 0));
  try {
    if (count > 0 && typeof nav.setAppBadge === 'function') {
      await nav.setAppBadge(count);
    } else if (count === 0 && typeof nav.clearAppBadge === 'function') {
      await nav.clearAppBadge();
    } else if (count === 0 && typeof nav.setAppBadge === 'function') {
      await nav.setAppBadge(0);
    }
  } catch {
    // Ignore unsupported / non-installed context errors safely
  }
}

export type DevicePopupState =
  | 'granted'
  | 'default'
  | 'denied'
  | 'ios-install-required'
  | 'gas-iframe'
  | 'unsupported';

export function resolveDevicePopupState(params: {
  hasNotificationApi: boolean;
  permission?: 'default' | 'granted' | 'denied';
  isIOS: boolean;
  isStandalone: boolean;
  isGas: boolean;
}): DevicePopupState {
  if (params.isGas) return 'gas-iframe';
  if (!params.hasNotificationApi) {
    if (params.isIOS && !params.isStandalone) {
      return 'ios-install-required';
    }
    return 'unsupported';
  }
  if (params.permission === 'granted') return 'granted';
  if (params.permission === 'denied') return 'denied';
  return 'default';
}

export interface ActorNameSource {
  username?: string | null;
  name?: string | null;
  role?: string | null;
}

export function resolveNotificationActorName(
  actor: string | null | undefined,
  users: readonly ActorNameSource[] = [],
  onlineUsers: readonly ActorNameSource[] = [],
  currentUser?: ActorNameSource | null
): string {
  const raw = String(actor ?? '').trim();
  if (!raw) return '';
  const needle = raw.toLowerCase();

  const pools: Array<readonly ActorNameSource[]> = [
    users,
    onlineUsers,
    currentUser ? [currentUser] : [],
  ];

  for (const pool of pools) {
    for (const candidate of pool) {
      const u = String(candidate?.username ?? '').trim().toLowerCase();
      const n = String(candidate?.name ?? '').trim();
      if (!n) continue;
      if ((u && u === needle) || n.toLowerCase() === needle) {
        return n;
      }
    }
  }

  return raw;
}

export function formatNotificationMessageWithActorName(
  message: string | null | undefined,
  rawActor: string | null | undefined,
  resolvedActorName: string | null | undefined
): string {
  const msg = String(message ?? '');
  const actor = String(rawActor ?? '').trim();
  const display = String(resolvedActorName ?? '').trim();
  if (!msg || !actor || !display || actor.toLowerCase() === display.toLowerCase()) {
    return msg;
  }

  const lowerMsg = msg.toLowerCase();
  const lowerActor = actor.toLowerCase();
  if (lowerMsg.startsWith(lowerActor)) {
    const after = msg.slice(actor.length);
    if (!after || /^[\s:：,\-]/.test(after)) {
      return `${display}${after}`;
    }
  }

  return msg;
}

export function deleteNotificationOptimistic(
  notifications: readonly RealtimeNotification[],
  notificationId: string
): RealtimeNotification[] {
  if (!Array.isArray(notifications)) return [];
  const targetId = String(notificationId ?? '').trim();
  if (!targetId) return [...notifications];
  return notifications.filter((n) => n?.id !== targetId);
}

export function isSuperAdminNotificationActor(
  actor: string | null | undefined,
  users: readonly ActorNameSource[] = [],
  onlineUsers: readonly ActorNameSource[] = [],
  currentUser?: ActorNameSource | null
): boolean {
  const raw = String(actor ?? '').trim();
  if (!raw) return false;
  const needle = raw.toLowerCase();

  const pools: Array<readonly ActorNameSource[]> = [
    users,
    onlineUsers,
    currentUser ? [currentUser] : [],
  ];

  for (const pool of pools) {
    for (const candidate of pool) {
      const u = String(candidate?.username ?? '').trim().toLowerCase();
      const n = String(candidate?.name ?? '').trim().toLowerCase();
      const role = String(candidate?.role ?? '').trim().toLowerCase();
      if ((u && u === needle) || (n && n === needle)) {
        return role === 'super admin';
      }
    }
  }

  return false;
}

export function stripLeadingActorFromMessage(
  message: string | null | undefined,
  rawActor: string | null | undefined,
  resolvedActorName?: string | null | undefined
): string {
  const msg = String(message ?? '').trim();
  if (!msg) return '';
  const candidates = [String(resolvedActorName ?? '').trim(), String(rawActor ?? '').trim()]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  for (const label of candidates) {
    if (msg.toLowerCase().startsWith(label.toLowerCase())) {
      const rest = msg.slice(label.length);
      if (!rest) return '';
      if (/^[\s:：,\-·]/.test(rest)) {
        return rest.replace(/^[\s:：,\-·]+/, '').trim();
      }
    }
  }
  return msg;
}

export function shouldSkipDuplicatePgAlert(
  recentBroadcastByTarget: Map<string, number>,
  targetId: string | null | undefined,
  nowMs = Date.now(),
  windowMs = 4500
): boolean {
  const key = String(targetId ?? '').trim().toLowerCase();
  if (!key) return false;
  const lastAt = recentBroadcastByTarget.get(key);
  if (typeof lastAt === 'number' && nowMs - lastAt >= 0 && nowMs - lastAt <= windowMs) {
    return true;
  }
  return false;
}

export interface GasSheetEditedProductSummary {
  id: string;
  code?: string;
  name: string;
  price: number;
}

export function formatGasSheetChangeSummary(params: {
  records: readonly GasSheetEditedProductSummary[];
  existingById: Readonly<Record<string, { price?: number | null } | undefined>>;
  singleCellPriceEdit?: {
    column: number;
    oldValue?: string | number;
    newValue?: string | number;
  } | null;
}): {
  action: 'created' | 'updated';
  title: string;
  message: string;
  targetId: string;
} {
  const fmtPrice = (val: number) =>
    Number.isFinite(val)
      ? val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : '0.00';

  const first = params.records[0];
  if (!first) {
    return {
      action: 'updated',
      title: 'อัปเดตสินค้าในสเปรดชีต',
      message: 'มีการอัปเดตข้อมูลสินค้าในสเปรดชีต',
      targetId: '',
    };
  }

  let createdCount = 0;
  let priceChangedCount = 0;
  let sampleOldPrice: number | null = null;
  let sampleNewPrice: number | null = null;

  for (const rec of params.records) {
    const existing = params.existingById[rec.id];
    if (!existing) {
      createdCount += 1;
    } else if (
      typeof existing.price === 'number' &&
      Number.isFinite(existing.price) &&
      Math.abs(existing.price - rec.price) > 0.0001
    ) {
      priceChangedCount += 1;
      if (sampleOldPrice === null) {
        sampleOldPrice = existing.price;
        sampleNewPrice = rec.price;
      }
    }
  }

  if (
    priceChangedCount === 0 &&
    params.records.length === 1 &&
    params.singleCellPriceEdit &&
    params.singleCellPriceEdit.column === 5
  ) {
    const parseNum = (raw: string | number | undefined) => {
      if (raw === undefined || raw === null || raw === '') return null;
      const n = Number(String(raw).replace(/,/g, '').trim());
      return Number.isFinite(n) ? n : null;
    };
    const oldP = parseNum(params.singleCellPriceEdit.oldValue);
    const newP = parseNum(params.singleCellPriceEdit.newValue);
    if (oldP !== null && newP !== null && Math.abs(oldP - newP) > 0.0001) {
      createdCount = 0;
      priceChangedCount = 1;
      sampleOldPrice = oldP;
      sampleNewPrice = newP;
    }
  }

  const displayName = String(first.name || first.code || first.id).trim();
  const extra =
    params.records.length > 1 ? ` (และอีก ${params.records.length - 1} รายการ)` : '';

  if (createdCount > 0 && createdCount === params.records.length) {
    return {
      action: 'created',
      title: 'เพิ่มสินค้าใหม่จากสเปรดชีต',
      message: `${displayName} (ราคา ${fmtPrice(first.price)} บาท)${extra}`,
      targetId: first.id,
    };
  }
  if (priceChangedCount > 0) {
    const newPriceVal = sampleNewPrice !== null ? sampleNewPrice : first.price;
    const priceDetail =
      sampleOldPrice !== null
        ? ` · ราคาใหม่ ${fmtPrice(newPriceVal)} บาท (เดิม ${fmtPrice(sampleOldPrice)} บาท)`
        : ` · ราคาใหม่ ${fmtPrice(newPriceVal)} บาท`;
    const priceChangedName =
      sampleNewPrice !== null
        ? String(
            params.records.find(
              (r) =>
                params.existingById[r.id]?.price === sampleOldPrice &&
                Math.abs(r.price - sampleNewPrice) < 0.0001
            )?.name || displayName
          ).trim()
        : displayName;
    return {
      action: 'updated',
      title: 'แก้ไขราคาสินค้าในสเปรดชีต',
      message: `${priceChangedName}${priceDetail}${extra}`,
      targetId: first.id,
    };
  }
  if (createdCount > 0) {
    return {
      action: 'created',
      title: 'เพิ่มสินค้าใหม่จากสเปรดชีต',
      message: `${displayName} (ราคา ${fmtPrice(first.price)} บาท)${extra}`,
      targetId: first.id,
    };
  }
  return {
    action: 'updated',
    title: 'อัปเดตสินค้าในสเปรดชีต',
    message: `${displayName}${extra}`,
    targetId: first.id,
  };
}

export const NOTIFICATION_SWIPE_DELETE_THRESHOLD_PX = 88;

export function resolveNotificationSwipeAxis(
  dx: number,
  dy: number
): 'none' | 'horizontal' | 'vertical' {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return 'vertical';
  if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return 'none';
  if (dx < 0 && Math.abs(dx) > Math.abs(dy) * 1.2) {
    return 'horizontal';
  }
  return 'vertical';
}

export function clampNotificationSwipeLeft(dx: number, rowWidth: number): number {
  if (!Number.isFinite(dx) || !Number.isFinite(rowWidth) || rowWidth <= 0) return 0;
  const maxLeftOffset = -(rowWidth * 0.78);
  return Math.min(0, Math.max(dx, maxLeftOffset));
}

export function shouldTriggerNotificationSwipeDelete(
  dragX: number,
  rowWidth: number
): boolean {
  if (!Number.isFinite(dragX) || !Number.isFinite(rowWidth) || rowWidth <= 0) return false;
  const threshold = Math.min(NOTIFICATION_SWIPE_DELETE_THRESHOLD_PX, rowWidth * 0.3);
  return dragX <= -threshold;
}

export type NotificationDateGroupKey = 'today' | 'yesterday' | 'earlier';

export interface NotificationDateGroup<T extends { createdAt: string }> {
  key: NotificationDateGroupKey;
  items: T[];
}

function getLocalDayOrdinal(date: Date): number {
  return Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000
  );
}

/**
 * Groups notifications into 'today', 'yesterday', and 'earlier' buckets using
 * the user's local calendar date, preserving original order within each group
 * and omitting empty buckets. Invalid timestamps fall back to 'earlier'.
 */
export function groupNotificationsByDate<T extends { createdAt: string }>(
  notifications: readonly T[],
  now: Date = new Date()
): NotificationDateGroup<T>[] {
  if (!Array.isArray(notifications) || notifications.length === 0) return [];
  const todayOrd = getLocalDayOrdinal(now);
  const buckets: Record<NotificationDateGroupKey, T[]> = {
    today: [],
    yesterday: [],
    earlier: [],
  };

  for (const item of notifications) {
    if (!item) continue;
    const parsed = new Date(item.createdAt);
    if (Number.isNaN(parsed.getTime())) {
      buckets.earlier.push(item);
      continue;
    }
    const diffDays = todayOrd - getLocalDayOrdinal(parsed);
    if (diffDays <= 0) {
      buckets.today.push(item);
    } else if (diffDays === 1) {
      buckets.yesterday.push(item);
    } else {
      buckets.earlier.push(item);
    }
  }

  const order: NotificationDateGroupKey[] = ['today', 'yesterday', 'earlier'];
  return order
    .filter((key) => buckets[key].length > 0)
    .map((key) => ({ key, items: buckets[key] }));
}

export type NotificationLinkPage =
  | 'products'
  | 'history'
  | 'backorder-records'
  | 'customers'
  | 'users'
  | 'audit-log';

export interface NotificationFocusTarget {
  page: NotificationLinkPage;
  targetId?: string;
  searchQuery?: string;
  openDetail?: boolean;
  nonce: number;
}

export interface NotificationNavigationTarget {
  page: NotificationLinkPage;
  targetId?: string;
  searchQuery?: string;
  openDetail: boolean;
  notFound?: boolean;
}

export interface NotificationLinkProduct {
  id: string;
  code: string;
  name: string;
}

export interface NotificationLinkQuotation {
  id?: string;
  quoteNumber: string;
  customerName?: string;
}

export interface NotificationLinkBackorder {
  id: string;
  poNumber?: string;
  customerName?: string;
}

export interface NotificationLinkCustomer {
  id: string;
  code?: string;
  name: string;
}

export interface NotificationLinkUser {
  id?: string;
  username: string;
  name?: string;
}

export interface ResolveNotificationTargetInput {
  notification: Pick<RealtimeNotification, 'category' | 'action' | 'targetId' | 'title' | 'message'>;
  products: readonly NotificationLinkProduct[];
  quotations: readonly NotificationLinkQuotation[];
  backorders: readonly NotificationLinkBackorder[];
  customers: readonly NotificationLinkCustomer[];
  users: readonly NotificationLinkUser[];
  userRole?: UserRole | string;
}

function normLinkText(value: string | undefined | null): string {
  return String(value ?? '').trim().toLowerCase();
}

function extractBracketCodes(text: string): string[] {
  const results: string[] = [];
  const regex = /\[([^\]]{2,40})\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const token = match[1].trim();
    if (token) results.push(token);
  }
  return results;
}

function extractQuoteNumberCandidate(text: string): string | null {
  const m = text.match(/\b((?:QT|Q|SQ)[-\s]?[A-Z0-9][A-Z0-9-]{2,})\b/i);
  if (m?.[1]) return m[1].trim();
  const thaiRef = text.match(/(?:เลขที่|ใบเสนอราคา)\s*[:#]?\s*([A-Z0-9][A-Z0-9/-]{3,})/i);
  if (thaiRef?.[1]) return thaiRef[1].trim();
  return null;
}

function extractPoNumberCandidate(text: string): string | null {
  const m = text.match(/\bPO[-\s#:]?[A-Z0-9][A-Z0-9/-]{1,}\b/i);
  if (m?.[0]) return m[0].trim();
  const ref = text.match(/(?:PO|พีโอ)\s*[:#]?\s*([A-Z0-9][A-Z0-9/-]{1,})/i);
  if (ref?.[1]) return ref[1].trim();
  return null;
}

function canViewBackorders(role: UserRole | string | undefined): boolean {
  const r = normLinkText(role);
  return r === 'super admin' || r === 'admin' || r === 'sale' || r === 'sales' || r === 'warehouse';
}

function canViewAuditLog(role: UserRole | string | undefined): boolean {
  const r = normLinkText(role);
  return r === 'super admin' || r === 'admin';
}

function canViewUsers(role: UserRole | string | undefined): boolean {
  return normLinkText(role) === 'super admin';
}

/**
 * Resolves the exact destination page and target record/search query when a user
 * clicks a notification or recent activity item.
 */
export function resolveNotificationNavigationTarget(
  input: ResolveNotificationTargetInput
): NotificationNavigationTarget {
  const { notification, products, quotations, backorders, customers, users, userRole } = input;
  const targetIdRaw = String(notification.targetId ?? '').trim();
  const targetIdNorm = targetIdRaw.toLowerCase();
  const actionNorm = normLinkText(notification.action);
  const titleText = String(notification.title ?? '');
  const messageText = String(notification.message ?? '');
  const combinedText = `${titleText} ${messageText}`;
  const isDeleteAction =
    actionNorm === 'delete' ||
    actionNorm === 'deleted' ||
    actionNorm === 'remove' ||
    /ลบ/.test(titleText) ||
    /\bdeleted\b/i.test(titleText);

  if (notification.category === 'product') {
    const bracketCodes = extractBracketCodes(combinedText);
    const byIdOrCode = targetIdNorm
      ? products.find(
          (p) => normLinkText(p.id) === targetIdNorm || normLinkText(p.code) === targetIdNorm
        )
      : undefined;
    const byBracket =
      !byIdOrCode && bracketCodes.length > 0
        ? products.find((p) => {
            const pCode = normLinkText(p.code);
            return bracketCodes.some((c) => normLinkText(c) === pCode);
          })
        : undefined;
    const msgNorm = normLinkText(combinedText);
    const byName =
      !byIdOrCode && !byBracket
        ? products.find((p) => {
            const nameNorm = normLinkText(p.name);
            return nameNorm.length >= 4 && msgNorm.includes(nameNorm);
          })
        : undefined;
    const matched = byIdOrCode ?? byBracket ?? byName;
    if (matched) {
      return {
        page: 'products',
        targetId: matched.id,
        searchQuery: matched.code || matched.name,
        openDetail: true,
      };
    }
    const fallbackQuery =
      bracketCodes[0] || (targetIdRaw && !/^prod-/i.test(targetIdRaw) ? targetIdRaw : '');
    return {
      page: 'products',
      searchQuery: fallbackQuery || undefined,
      openDetail: false,
      notFound: true,
    };
  }

  if (notification.category === 'quotation') {
    const quoteCandidate = extractQuoteNumberCandidate(combinedText);
    const quoteCandidateNorm = normLinkText(quoteCandidate);
    const matched =
      (targetIdNorm
        ? quotations.find(
            (q) =>
              normLinkText(q.id) === targetIdNorm ||
              normLinkText(q.quoteNumber) === targetIdNorm
          )
        : undefined) ??
      (quoteCandidateNorm
        ? quotations.find((q) => normLinkText(q.quoteNumber) === quoteCandidateNorm)
        : undefined);

    if (matched) {
      return {
        page: 'history',
        targetId: matched.id || matched.quoteNumber,
        searchQuery: matched.quoteNumber,
        openDetail: true,
      };
    }

    const fallbackQuery =
      quoteCandidate ||
      (targetIdRaw && !/^qt-id-/i.test(targetIdRaw) ? targetIdRaw : undefined);

    if (isDeleteAction && canViewAuditLog(userRole)) {
      return {
        page: 'audit-log',
        searchQuery: fallbackQuery,
        openDetail: false,
        notFound: true,
      };
    }

    return {
      page: 'history',
      searchQuery: fallbackQuery,
      openDetail: false,
      notFound: true,
    };
  }

  if (notification.category === 'backorder') {
    const poCandidate = extractPoNumberCandidate(combinedText);
    const poNorm = normLinkText(poCandidate);
    const matched =
      (targetIdNorm
        ? backorders.find(
            (b) =>
              normLinkText(b.id) === targetIdNorm ||
              normLinkText(b.poNumber) === targetIdNorm
          )
        : undefined) ??
      (poNorm
        ? backorders.find((b) => normLinkText(b.poNumber) === poNorm)
        : undefined);

    const fallbackQuery = poCandidate || targetIdRaw || undefined;

    if (!canViewBackorders(userRole)) {
      return {
        page: 'history',
        searchQuery: fallbackQuery,
        openDetail: false,
        notFound: true,
      };
    }

    if (matched) {
      return {
        page: 'backorder-records',
        targetId: matched.id,
        searchQuery: matched.poNumber || matched.customerName || undefined,
        openDetail: true,
      };
    }

    if (isDeleteAction && canViewAuditLog(userRole)) {
      return {
        page: 'audit-log',
        searchQuery: fallbackQuery,
        openDetail: false,
        notFound: true,
      };
    }

    return {
      page: 'backorder-records',
      searchQuery: fallbackQuery,
      openDetail: false,
      notFound: true,
    };
  }

  if (notification.category === 'customer') {
    const bracketCodes = extractBracketCodes(combinedText);
    const msgNorm = normLinkText(combinedText);
    const matched =
      (targetIdNorm
        ? customers.find(
            (c) =>
              normLinkText(c.id) === targetIdNorm || normLinkText(c.code) === targetIdNorm
          )
        : undefined) ??
      (bracketCodes.length > 0
        ? customers.find((c) => {
            const cCode = normLinkText(c.code);
            return Boolean(cCode) && bracketCodes.some((k) => normLinkText(k) === cCode);
          })
        : undefined) ??
      customers.find((c) => {
        const nameNorm = normLinkText(c.name);
        return nameNorm.length >= 3 && msgNorm.includes(nameNorm);
      });

    if (matched) {
      return {
        page: 'customers',
        targetId: matched.id,
        searchQuery: matched.code || matched.name,
        openDetail: true,
      };
    }

    return {
      page: 'customers',
      searchQuery: bracketCodes[0] || targetIdRaw || undefined,
      openDetail: false,
      notFound: true,
    };
  }

  if (notification.category === 'user') {
    if (!canViewUsers(userRole)) {
      return {
        page: canViewAuditLog(userRole) ? 'audit-log' : 'products',
        searchQuery: targetIdRaw || undefined,
        openDetail: false,
        notFound: true,
      };
    }

    const msgNorm = normLinkText(combinedText);
    const matched =
      (targetIdNorm
        ? users.find(
            (u) =>
              normLinkText(u.id) === targetIdNorm ||
              normLinkText(u.username) === targetIdNorm
          )
        : undefined) ??
      users.find((u) => {
        const un = normLinkText(u.username);
        const nm = normLinkText(u.name);
        return (un.length >= 3 && msgNorm.includes(un)) || (nm.length >= 3 && msgNorm.includes(nm));
      });

    if (matched) {
      return {
        page: 'users',
        targetId: matched.id || matched.username,
        searchQuery: matched.username,
        openDetail: true,
      };
    }

    return {
      page: 'users',
      searchQuery: targetIdRaw || undefined,
      openDetail: false,
      notFound: true,
    };
  }

  // System / fallback
  if (canViewAuditLog(userRole)) {
    return {
      page: 'audit-log',
      openDetail: false,
    };
  }
  return {
    page: 'products',
    openDetail: false,
  };
}


