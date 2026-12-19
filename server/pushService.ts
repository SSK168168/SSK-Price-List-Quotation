import fs from 'node:fs';
import path from 'node:path';
import * as webpush from 'web-push';
import { canViewBackorderRecords } from '../src/shared/backorderUtils.ts';
import type { RealtimeNotification, UserRole } from '../src/shared/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const VAPID_KEYS_PATH = path.join(DATA_DIR, 'vapid-keys.json');
const SUBSCRIPTIONS_PATH = path.join(DATA_DIR, 'push-subscriptions.json');
const MAX_ENDPOINT_LENGTH = 2048;
const MAX_KEY_LENGTH = 512;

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

export interface VapidKeyPair {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export function isValidPushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string') return false;
  const trimmed = endpoint.trim();
  if (!trimmed || trimmed.length > MAX_ENDPOINT_LENGTH) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host === '127.0.0.1' || host === '::1') {
      return false;
    }
    return true;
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
    return true;
  });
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
    badgeCount: safeBadge,
  });
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadOrCreateVapidKeys(): VapidKeyPair {
  const envPublic = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPrivate = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const envSubject = String(process.env.VAPID_SUBJECT || 'mailto:admin@example.com').trim();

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
          subject: parsed.subject || envSubject,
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
  } catch {
    // ignore disk write failures gracefully
  }
}

export class PushNotificationService {
  private readonly keys: VapidKeyPair;
  private subscriptions: StoredPushSubscription[];

  constructor() {
    this.keys = loadOrCreateVapidKeys();
    webpush.setVapidDetails(this.keys.subject, this.keys.publicKey, this.keys.privateKey);
    this.subscriptions = loadSubscriptionsFromDisk();
  }

  getPublicKey(): string {
    return this.keys.publicKey;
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

  async sendNotification(
    notification: RealtimeNotification,
    options: {
      excludeUsername?: string;
      backorderOnly?: boolean;
      getUserRole: (username: string) => UserRole | null;
      getUnreadCount: (username: string) => number;
    }
  ): Promise<void> {
    const recipients = filterRecipientSubscriptions(this.subscriptions, {
      excludeUsername: options.excludeUsername,
      backorderOnly: options.backorderOnly,
      getUserRole: options.getUserRole,
    });
    if (recipients.length === 0) return;

    const expiredEndpoints: string[] = [];

    await Promise.allSettled(
      recipients.map(async (sub) => {
        const badgeCount = options.getUnreadCount(sub.username);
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
        } catch (err) {
          const statusCode =
            typeof err === 'object' && err !== null && 'statusCode' in err
              ? Number((err as { statusCode?: unknown }).statusCode)
              : 0;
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
  }
}
