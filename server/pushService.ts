import fs from 'node:fs';
import path from 'node:path';
import * as webpush from 'web-push';
import { canViewBackorderRecords } from '../src/shared/backorderUtils.ts';
import type { RealtimeNotification, UserRole } from '../src/shared/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const VAPID_KEYS_PATH = path.join(DATA_DIR, 'vapid-keys.json');
const SUBSCRIPTIONS_PATH = path.join(DATA_DIR, 'push-subscriptions.json');
const PUSH_STATE_PATH = path.join(DATA_DIR, 'push-state.json');
const MAX_ENDPOINT_LENGTH = 2048;
const MAX_KEY_LENGTH = 512;
const MAX_TRACKED_NOTIFICATIONS = 100;
const USERNAME_PATTERN = /^[a-zA-Z0-9._@\-\u0E00-\u0E7F]{2,64}$/;

export interface PushSubscriptionKeys {
  p256dh: string;
  auth: string;
}

export interface BrowserPushSubscriptionInput {
  endpoint: string;
  expirationTime?: number | null;
  keys: PushSubscriptionKeys;
}

export interface StoredPushSubscription {
  endpoint: string;
  expirationTime: number | null;
  keys: PushSubscriptionKeys;
  username: string;
  createdAt: string;
  updatedAt: string;
}

export interface TrackedPushNotification {
  id: string;
  actor: string;
  backorderOnly: boolean;
  readBy: string[];
  createdAt: string;
}

export interface PushStateData {
  notifications: TrackedPushNotification[];
  userUnreadOverrides: Record<string, { count: number; syncedAt: string }>;
}

export interface PushDispatchResult {
  recipients: number;
  sent: number;
  failed: number;
  removedExpired: number;
}

export interface PushUserDeliveryResult extends PushDispatchResult {
  statusCodes: number[];
}

export interface VapidKeyPair {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export function isValidPushUsername(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  return USERNAME_PATTERN.test(trimmed);
}

function isPrivateOrLocalHostname(rawHost: string): boolean {
  const host = rawHost.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '0.0.0.0' ||
    host === '::' ||
    host === '::1'
  ) {
    return true;
  }
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (host.includes(':')) {
    if (host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) {
      return true;
    }
    if (host.startsWith('::ffff:')) {
      return isPrivateOrLocalHostname(host.slice('::ffff:'.length));
    }
  }
  return false;
}

const TRUSTED_PUSH_EXACT_HOSTS = new Set([
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'push.api.opera.com',
]);

const TRUSTED_PUSH_HOST_SUFFIXES = [
  '.push.apple.com',
  '.notify.windows.com',
  '.push.services.mozilla.com',
  '.push.samsungosp.com',
];

function isTrustedPushHost(host: string): boolean {
  if (TRUSTED_PUSH_EXACT_HOSTS.has(host)) return true;
  if (TRUSTED_PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix) && host.length > suffix.length)) {
    return true;
  }
  const extraRaw = String(process.env.PUSH_ALLOWED_HOSTS || '').trim();
  if (extraRaw) {
    for (const item of extraRaw.split(',')) {
      const clean = item.trim().toLowerCase();
      if (!clean) continue;
      if (clean.startsWith('.')) {
        if (host.endsWith(clean) && host.length > clean.length) return true;
      } else if (host === clean) {
        return true;
      }
    }
  }
  return false;
}

export function isValidPushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string') return false;
  const trimmed = endpoint.trim();
  if (!trimmed || trimmed.length > MAX_ENDPOINT_LENGTH) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (isPrivateOrLocalHostname(host)) {
      return false;
    }
    return isTrustedPushHost(host);
  } catch {
    return false;
  }
}

export function isValidPushSubscriptionInput(
  raw: unknown
): raw is BrowserPushSubscriptionInput {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Record<string, unknown>;
  if (!isValidPushEndpoint(candidate.endpoint)) return false;

  const keys = candidate.keys;
  if (!keys || typeof keys !== 'object') return false;
  const keyObj = keys as Record<string, unknown>;
  const p256dh = typeof keyObj.p256dh === 'string' ? keyObj.p256dh.trim() : '';
  const auth = typeof keyObj.auth === 'string' ? keyObj.auth.trim() : '';

  if (
    !p256dh ||
    !auth ||
    p256dh.length > MAX_KEY_LENGTH ||
    auth.length > MAX_KEY_LENGTH
  ) {
    return false;
  }
  return true;
}

export function upsertPushSubscriptionRecord(
  records: readonly StoredPushSubscription[],
  username: string,
  input: BrowserPushSubscriptionInput,
  nowIso = new Date().toISOString()
): StoredPushSubscription[] {
  const cleanUser = username.trim();
  const cleanEndpoint = input.endpoint.trim();
  const existing = records.find((r) => r.endpoint === cleanEndpoint);
  const nextEntry: StoredPushSubscription = {
    endpoint: cleanEndpoint,
    expirationTime:
      typeof input.expirationTime === 'number' && Number.isFinite(input.expirationTime)
        ? input.expirationTime
        : null,
    keys: {
      p256dh: input.keys.p256dh.trim(),
      auth: input.keys.auth.trim(),
    },
    username: cleanUser,
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso,
  };
  const rest = records.filter((r) => r.endpoint !== cleanEndpoint);
  return [...rest, nextEntry];
}

export function removePushSubscriptionRecord(
  records: readonly StoredPushSubscription[],
  endpoint: string,
  username?: string
): StoredPushSubscription[] {
  const cleanEndpoint = endpoint.trim();
  const userKey = String(username ?? '').trim().toLowerCase();
  return records.filter((r) => {
    if (r.endpoint !== cleanEndpoint) return true;
    if (!userKey) return false;
    return r.username.trim().toLowerCase() !== userKey;
  });
}

export function filterRecipientSubscriptions(
  records: readonly StoredPushSubscription[],
  options: {
    excludeUsername?: string;
    backorderOnly?: boolean;
    getUserRole: (username: string) => UserRole | null;
    canReceive?: (username: string, role: UserRole) => boolean;
  }
): StoredPushSubscription[] {
  const excludeKey = String(options.excludeUsername ?? '').trim().toLowerCase();
  return records.filter((sub) => {
    const subUserKey = sub.username.trim().toLowerCase();
    if (!subUserKey) return false;
    if (excludeKey && subUserKey === excludeKey) return false;
    const role = options.getUserRole(sub.username);
    if (!role) return false;
    if (options.backorderOnly && !canViewBackorderRecords(role)) return false;
    if (options.canReceive && !options.canReceive(sub.username, role)) return false;
    return true;
  });
}

export function upsertTrackedNotification(
  list: readonly TrackedPushNotification[],
  entry: {
    id: string;
    actor: string;
    backorderOnly?: boolean;
    readBy?: readonly string[];
    createdAt?: string;
  }
): TrackedPushNotification[] {
  const cleanId = String(entry.id || '').trim();
  if (!cleanId) return [...list];
  const actorKey = String(entry.actor || '').trim().toLowerCase();
  const normalizedReadBy = new Set<string>();
  for (const r of entry.readBy || []) {
    const key = String(r || '').trim().toLowerCase();
    if (key) normalizedReadBy.add(key);
  }
  if (actorKey) {
    normalizedReadBy.add(actorKey);
  }

  const existing = list.find((item) => item.id === cleanId);
  if (existing) {
    for (const r of existing.readBy) {
      normalizedReadBy.add(r.trim().toLowerCase());
    }
  }

  const next: TrackedPushNotification = {
    id: cleanId,
    actor: String(entry.actor || '').trim(),
    backorderOnly: Boolean(entry.backorderOnly ?? existing?.backorderOnly),
    readBy: Array.from(normalizedReadBy),
    createdAt: entry.createdAt || existing?.createdAt || new Date().toISOString(),
  };

  return [next, ...list.filter((item) => item.id !== cleanId)].slice(0, MAX_TRACKED_NOTIFICATIONS);
}

export function computeTrackedUnreadCount(
  state: PushStateData,
  username: string,
  role: UserRole | null
): number {
  const userKey = String(username || '').trim().toLowerCase();
  if (!userKey) return 0;

  let trackedCount = 0;
  for (const n of state.notifications) {
    if (n.backorderOnly && !canViewBackorderRecords(role)) continue;
    if (!n.readBy.some((r) => r.trim().toLowerCase() === userKey)) {
      trackedCount += 1;
    }
  }

  const override = state.userUnreadOverrides[userKey];
  if (override && typeof override.count === 'number' && Number.isFinite(override.count)) {
    const overrideTs = Date.parse(override.syncedAt) || 0;
    const newerUnread = state.notifications.filter((n) => {
      if (n.backorderOnly && !canViewBackorderRecords(role)) return false;
      if (n.readBy.some((r) => r.trim().toLowerCase() === userKey)) return false;
      return (Date.parse(n.createdAt) || 0) > overrideTs;
    }).length;
    return Math.max(0, Math.floor(override.count) + newerUnread);
  }

  return trackedCount;
}

export function buildPushPayload(
  notification: RealtimeNotification,
  badgeCount: number
): string {
  const safeBadge = Math.max(0, Math.floor(Number(badgeCount) || 0));
  return JSON.stringify({
    title: String(notification.title || 'SSK Price List'),
    body: String(notification.message || ''),
    notificationId: String(notification.id || ''),
    category: String(notification.category || 'system'),
    tag: notification.id ? `ssk-notif-${notification.id}` : 'ssk-live-alert',
    badgeCount: safeBadge,
  });
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

const DEFAULT_VAPID_SUBJECT = 'mailto:srisongsakul.ssk@gmail.com';
const DISPATCH_DEDUPE_TTL_MS = 120_000;

export function normalizeVapidSubject(raw: unknown): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed.toLowerCase() === 'mailto:admin@example.com') {
    return DEFAULT_VAPID_SUBJECT;
  }
  if (/^(mailto:|https:\/\/)/i.test(trimmed)) return trimmed;
  if (trimmed.includes('@')) return `mailto:${trimmed}`;
  return DEFAULT_VAPID_SUBJECT;
}

function loadOrCreateVapidKeys(): VapidKeyPair {
  const envPublic = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPrivate = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const envSubject = normalizeVapidSubject(process.env.VAPID_SUBJECT);

  if (envPublic && envPrivate) {
    return { publicKey: envPublic, privateKey: envPrivate, subject: envSubject };
  }

  try {
    if (fs.existsSync(VAPID_KEYS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(VAPID_KEYS_PATH, 'utf8')) as Partial<VapidKeyPair>;
      if (parsed.publicKey && parsed.privateKey) {
        return {
          publicKey: parsed.publicKey,
          privateKey: parsed.privateKey,
          subject: normalizeVapidSubject(parsed.subject || envSubject),
        };
      }
    }
  } catch {
    // regenerate if unreadable
  }

  ensureDataDir();
  const generated = webpush.generateVAPIDKeys();
  const pair: VapidKeyPair = {
    publicKey: generated.publicKey,
    privateKey: generated.privateKey,
    subject: envSubject,
  };
  fs.writeFileSync(VAPID_KEYS_PATH, JSON.stringify(pair, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
  return pair;
}

function loadSubscriptionsFromDisk(): StoredPushSubscription[] {
  try {
    if (!fs.existsSync(SUBSCRIPTIONS_PATH)) return [];
    const parsed = JSON.parse(fs.readFileSync(SUBSCRIPTIONS_PATH, 'utf8'));
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StoredPushSubscription =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.username === 'string' &&
        isValidPushSubscriptionInput(item)
    );
  } catch {
    return [];
  }
}

function saveSubscriptionsToDisk(records: readonly StoredPushSubscription[]) {
  try {
    ensureDataDir();
    const tmpPath = `${SUBSCRIPTIONS_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(records, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
    fs.renameSync(tmpPath, SUBSCRIPTIONS_PATH);
  } catch (err) {
    console.error('[push] Failed to save subscriptions:', err instanceof Error ? err.message : err);
  }
}

function loadPushStateFromDisk(): PushStateData {
  try {
    if (!fs.existsSync(PUSH_STATE_PATH)) {
      return { notifications: [], userUnreadOverrides: {} };
    }
    const parsed = JSON.parse(fs.readFileSync(PUSH_STATE_PATH, 'utf8')) as Partial<PushStateData>;
    return {
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications.slice(0, MAX_TRACKED_NOTIFICATIONS) : [],
      userUnreadOverrides:
        parsed.userUnreadOverrides && typeof parsed.userUnreadOverrides === 'object'
          ? parsed.userUnreadOverrides
          : {},
    };
  } catch {
    return { notifications: [], userUnreadOverrides: {} };
  }
}

function savePushStateToDisk(state: PushStateData) {
  try {
    ensureDataDir();
    const tmpPath = `${PUSH_STATE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
    fs.renameSync(tmpPath, PUSH_STATE_PATH);
  } catch (err) {
    console.error('[push] Failed to save push state:', err instanceof Error ? err.message : err);
  }
}

function getEndpointHost(endpoint: string): string {
  try {
    return new URL(endpoint).hostname;
  } catch {
    return 'unknown-host';
  }
}

export class PushNotificationService {
  private readonly keys: VapidKeyPair;
  private subscriptions: StoredPushSubscription[];
  private state: PushStateData;
  private recentDispatchedIds = new Map<string, number>();

  constructor() {
    this.keys = loadOrCreateVapidKeys();
    webpush.setVapidDetails(this.keys.subject, this.keys.publicKey, this.keys.privateKey);
    this.subscriptions = loadSubscriptionsFromDisk();
    this.state = loadPushStateFromDisk();
  }

  getPublicKey(): string {
    return this.keys.publicKey;
  }

  getSubscriptionCount(): number {
    return this.subscriptions.length;
  }

  getUserSubscriptionCount(username: string): number {
    const userKey = String(username || '').trim().toLowerCase();
    if (!userKey) return 0;
    return this.subscriptions.filter((sub) => sub.username.trim().toLowerCase() === userKey).length;
  }

  hasSubscription(endpoint: string, username?: string): boolean {
    const cleanEndpoint = String(endpoint || '').trim();
    if (!cleanEndpoint) return false;
    const userKey = String(username ?? '').trim().toLowerCase();
    return this.subscriptions.some((sub) => {
      if (sub.endpoint !== cleanEndpoint) return false;
      if (!userKey) return true;
      return sub.username.trim().toLowerCase() === userKey;
    });
  }

  hasRecentlyDispatched(notificationId: string, nowMs = Date.now()): boolean {
    const cleanId = String(notificationId || '').trim();
    if (!cleanId) return false;
    this.pruneRecentDispatches(nowMs);
    const ts = this.recentDispatchedIds.get(cleanId);
    return typeof ts === 'number' && nowMs - ts <= DISPATCH_DEDUPE_TTL_MS;
  }

  private pruneRecentDispatches(nowMs = Date.now()): void {
    if (this.recentDispatchedIds.size < 200) return;
    for (const [id, ts] of this.recentDispatchedIds.entries()) {
      if (nowMs - ts > DISPATCH_DEDUPE_TTL_MS) {
        this.recentDispatchedIds.delete(id);
      }
    }
  }

  subscribe(username: string, input: BrowserPushSubscriptionInput): void {
    this.subscriptions = upsertPushSubscriptionRecord(this.subscriptions, username, input);
    saveSubscriptionsToDisk(this.subscriptions);
  }

  unsubscribe(endpoint: string, username?: string): void {
    const next = removePushSubscriptionRecord(this.subscriptions, endpoint, username);
    if (next.length !== this.subscriptions.length) {
      this.subscriptions = next;
      saveSubscriptionsToDisk(this.subscriptions);
    }
  }

  recordNotification(
    notification: RealtimeNotification,
    options?: { actorUsername?: string; backorderOnly?: boolean }
  ): void {
    const readBy = new Set<string>(
      (notification.readBy || []).map((r) => String(r || '').trim().toLowerCase()).filter(Boolean)
    );
    const actorUserKey = String(options?.actorUsername || '').trim().toLowerCase();
    if (actorUserKey) readBy.add(actorUserKey);

    this.state.notifications = upsertTrackedNotification(this.state.notifications, {
      id: notification.id,
      actor: options?.actorUsername || notification.actor,
      backorderOnly: options?.backorderOnly ?? notification.category === 'backorder',
      readBy: Array.from(readBy),
      createdAt: notification.createdAt || new Date().toISOString(),
    });
    savePushStateToDisk(this.state);
  }

  syncUserUnreadState(
    username: string,
    payload: {
      unreadCount?: number;
      markAllRead?: boolean;
      readNotificationId?: string;
      cleared?: boolean;
    }
  ): void {
    const userKey = String(username || '').trim().toLowerCase();
    if (!userKey) return;

    if (payload.cleared) {
      this.state.notifications = [];
      this.state.userUnreadOverrides = {};
      savePushStateToDisk(this.state);
      return;
    }

    if (payload.markAllRead) {
      this.state.notifications = this.state.notifications.map((n) => {
        if (n.readBy.some((r) => r.trim().toLowerCase() === userKey)) return n;
        return { ...n, readBy: [...n.readBy, userKey] };
      });
    }

    if (payload.readNotificationId) {
      const targetId = payload.readNotificationId.trim();
      this.state.notifications = this.state.notifications.map((n) => {
        if (n.id !== targetId) return n;
        if (n.readBy.some((r) => r.trim().toLowerCase() === userKey)) return n;
        return { ...n, readBy: [...n.readBy, userKey] };
      });
    }

    if (typeof payload.unreadCount === 'number' && Number.isFinite(payload.unreadCount)) {
      this.state.userUnreadOverrides[userKey] = {
        count: Math.max(0, Math.floor(payload.unreadCount)),
        syncedAt: new Date().toISOString(),
      };
    } else if (payload.markAllRead) {
      this.state.userUnreadOverrides[userKey] = {
        count: 0,
        syncedAt: new Date().toISOString(),
      };
    }

    savePushStateToDisk(this.state);
  }

  getUnreadCount(username: string, role: UserRole | null, fallbackCount = 0): number {
    const userKey = String(username || '').trim().toLowerCase();
    if (!userKey) return 0;
    const hasOverride = Boolean(this.state.userUnreadOverrides[userKey]);
    if (hasOverride || this.state.notifications.length > 0) {
      return computeTrackedUnreadCount(this.state, username, role);
    }
    return Math.max(0, Math.floor(Number(fallbackCount) || 0));
  }

  async sendNotification(
    notification: RealtimeNotification,
    options: {
      excludeUsername?: string;
      backorderOnly?: boolean;
      record?: boolean;
      getUserRole: (username: string) => UserRole | null;
      getUnreadCount?: (username: string) => number;
      canReceive?: (username: string, role: UserRole) => boolean;
    }
  ): Promise<PushDispatchResult> {
    const notifId = String(notification.id || '').trim();
    if (notifId) {
      const nowMs = Date.now();
      this.pruneRecentDispatches(nowMs);
      if (this.hasRecentlyDispatched(notifId, nowMs)) {
        return { recipients: 0, sent: 0, failed: 0, removedExpired: 0 };
      }
      this.recentDispatchedIds.set(notifId, nowMs);
    }

    if (options.record !== false) {
      this.recordNotification(notification, {
        actorUsername: options.excludeUsername ?? notification.actor,
        backorderOnly: options.backorderOnly,
      });
    }

    const recipients = filterRecipientSubscriptions(this.subscriptions, {
      excludeUsername: options.excludeUsername,
      backorderOnly: options.backorderOnly,
      getUserRole: options.getUserRole,
      canReceive: options.canReceive,
    });
    if (recipients.length === 0) {
      return { recipients: 0, sent: 0, failed: 0, removedExpired: 0 };
    }

    const expiredEndpoints: string[] = [];
    let sent = 0;
    let failed = 0;

    await Promise.allSettled(
      recipients.map(async (sub) => {
        const role = options.getUserRole(sub.username);
        const fallback = options.getUnreadCount ? options.getUnreadCount(sub.username) : 0;
        const badgeCount = Math.max(
          1,
          this.getUnreadCount(sub.username, role, fallback)
        );
        const payload = buildPushPayload(notification, badgeCount);
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              expirationTime: sub.expirationTime,
              keys: sub.keys,
            },
            payload,
            {
              TTL: 60 * 60 * 24,
              urgency: 'high',
            }
          );
          sent += 1;
        } catch (err) {
          failed += 1;
          const statusCode =
            typeof err === 'object' && err !== null && 'statusCode' in err
              ? Number((err as { statusCode?: unknown }).statusCode)
              : 0;
          const bodySnippet =
            typeof err === 'object' && err !== null && 'body' in err
              ? String((err as { body?: unknown }).body || '').slice(0, 120)
              : err instanceof Error
                ? err.message
                : '';
          console.warn(
            `[push] Delivery failed (${statusCode || 'ERR'}) to ${getEndpointHost(sub.endpoint)}${bodySnippet ? `: ${bodySnippet}` : ''}`
          );
          if (statusCode === 404 || statusCode === 410) {
            expiredEndpoints.push(sub.endpoint);
          }
        }
      })
    );

    if (expiredEndpoints.length > 0) {
      const expiredSet = new Set(expiredEndpoints);
      this.subscriptions = this.subscriptions.filter((s) => !expiredSet.has(s.endpoint));
      saveSubscriptionsToDisk(this.subscriptions);
    }

    return {
      recipients: recipients.length,
      sent,
      failed,
      removedExpired: expiredEndpoints.length,
    };
  }

  async sendToUser(
    username: string,
    notification: RealtimeNotification,
    options?: {
      endpoint?: string;
      badgeCount?: number;
      sender?: (
        sub: { endpoint: string; expirationTime: number | null; keys: PushSubscriptionKeys },
        payload: string,
        opts: { TTL: number; urgency: 'high' }
      ) => Promise<unknown>;
    }
  ): Promise<PushUserDeliveryResult> {
    const userKey = String(username || '').trim().toLowerCase();
    const filterEndpoint = String(options?.endpoint || '').trim();
    if (!userKey) {
      return { recipients: 0, sent: 0, failed: 0, removedExpired: 0, statusCodes: [] };
    }

    const targets = this.subscriptions.filter((sub) => {
      if (sub.username.trim().toLowerCase() !== userKey) return false;
      if (filterEndpoint && sub.endpoint !== filterEndpoint) return false;
      return true;
    });

    if (targets.length === 0) {
      return { recipients: 0, sent: 0, failed: 0, removedExpired: 0, statusCodes: [] };
    }

    const badgeCount = Math.max(0, Math.floor(Number(options?.badgeCount) || 0));
    const payload = buildPushPayload(notification, badgeCount);
    const sendFn =
      options?.sender ||
      ((sub, body, opts) => webpush.sendNotification(sub, body, opts));

    const expiredEndpoints: string[] = [];
    const statusCodes: number[] = [];
    let sent = 0;
    let failed = 0;

    await Promise.allSettled(
      targets.map(async (sub) => {
        try {
          await sendFn(
            {
              endpoint: sub.endpoint,
              expirationTime: sub.expirationTime,
              keys: sub.keys,
            },
            payload,
            {
              TTL: 60 * 60 * 24,
              urgency: 'high',
            }
          );
          sent += 1;
          statusCodes.push(201);
        } catch (err) {
          failed += 1;
          const statusCode =
            typeof err === 'object' && err !== null && 'statusCode' in err
              ? Number((err as { statusCode?: unknown }).statusCode)
              : 0;
          if (statusCode > 0) statusCodes.push(statusCode);
          const bodySnippet =
            typeof err === 'object' && err !== null && 'body' in err
              ? String((err as { body?: unknown }).body || '').slice(0, 120)
              : err instanceof Error
                ? err.message
                : '';
          console.warn(
            `[push] Test delivery failed (${statusCode || 'ERR'}) to ${getEndpointHost(sub.endpoint)}${bodySnippet ? `: ${bodySnippet}` : ''}`
          );
          if (statusCode === 404 || statusCode === 410) {
            expiredEndpoints.push(sub.endpoint);
          }
        }
      })
    );

    if (expiredEndpoints.length > 0) {
      const expiredSet = new Set(expiredEndpoints);
      this.subscriptions = this.subscriptions.filter((s) => !expiredSet.has(s.endpoint));
      saveSubscriptionsToDisk(this.subscriptions);
    }

    return {
      recipients: targets.length,
      sent,
      failed,
      removedExpired: expiredEndpoints.length,
      statusCodes,
    };
  }
}
