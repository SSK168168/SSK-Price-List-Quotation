import type { NotificationCategory, Product, RealtimeNotification } from '../shared/types.ts';

export const SUPABASE_LIVE_CHANNEL = 'live-alerts';
export const SUPABASE_ALERT_EVENT = 'product-alert';
export const SUPABASE_ALERT_TAG = 'ssk-live-alert';
export const SUPABASE_PRODUCT_COLUMNS =
  'id,code,name,pkg,unit,price,discount,cash_percent,note,category,updated_at,updated_by';

export type SupabaseRealtimeStatus =
  | 'unconfigured'
  | 'connecting'
  | 'connected'
  | 'disconnected';

export interface SskRuntimeConfig {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  APPS_SCRIPT_URL?: string;
}

export interface SupabaseConfig {
  url: string;
  anonKey: string;
  appsScriptUrl?: string;
}

export interface SupabaseBroadcastPayload {
  id?: string;
  category?: NotificationCategory;
  targetId?: string;
  title?: string;
  body?: string;
  productId?: string;
  code?: string;
  name?: string;
  actionType?: 'create' | 'update' | 'delete' | 'sync';
  sender?: string;
  timestamp?: string;
}

export interface SupabaseProductRow {
  id: string;
  code?: string | null;
  name?: string | null;
  pkg?: string | null;
  unit?: string | null;
  price?: number | string | null;
  discount?: string | null;
  cash_percent?: string | null;
  note?: string | null;
  category?: string | null;
  updated_at?: string | null;
  updated_by?: string | null;
}

export interface SupabaseDbChangePayload {
  eventType?: 'INSERT' | 'UPDATE' | 'DELETE' | string;
  new?: Partial<SupabaseProductRow> | null;
  old?: Partial<SupabaseProductRow> | null;
}

interface SupabaseChannelLike {
  on: (
    type: string,
    filter: Record<string, unknown>,
    callback: (payload: Record<string, unknown>) => void
  ) => SupabaseChannelLike;
  subscribe: (callback?: (status: string) => void) => SupabaseChannelLike;
  send: (args: {
    type: string;
    event: string;
    payload: Record<string, unknown>;
  }) => Promise<unknown>;
}

interface SupabaseQueryResult {
  error: { message?: string } | null;
}

interface SupabaseClientLike {
  channel: (
    name: string,
    options?: { config?: { broadcast?: { self?: boolean } } }
  ) => SupabaseChannelLike;
  removeChannel: (channel: SupabaseChannelLike) => Promise<unknown> | unknown;
  from: (table: string) => {
    upsert: (
      values: Record<string, unknown> | Record<string, unknown>[],
      options?: { onConflict?: string }
    ) => Promise<SupabaseQueryResult>;
    delete: () => {
      eq: (column: string, value: string) => Promise<SupabaseQueryResult>;
    };
  };
}

declare global {
  interface Window {
    __SSK_CONFIG__?: SskRuntimeConfig;
    supabase?: {
      createClient: (
        url: string,
        key: string,
        options?: Record<string, unknown>
      ) => SupabaseClientLike;
    };
  }
}

export function isValidSupabaseConfig(
  url?: string | null,
  anonKey?: string | null
): boolean {
  const cleanUrl = String(url ?? '').trim();
  const cleanKey = String(anonKey ?? '').trim();
  if (!cleanUrl || !cleanKey) return false;
  if (!cleanUrl.startsWith('https://')) return false;
  if (cleanUrl.includes('YOUR_PROJECT_ID')) return false;
  if (cleanKey.includes('YOUR_SUPABASE_ANON_KEY')) return false;
  if (cleanKey.length < 20) return false;
  return true;
}

export function readSupabaseConfig(): SupabaseConfig | null {
  if (typeof window === 'undefined') return null;

  let overrideUrl = '';
  let overrideKey = '';
  try {
    const raw = window.localStorage.getItem('sskSupabaseConfig');
    if (raw) {
      const parsed = JSON.parse(raw) as { url?: string; anonKey?: string };
      overrideUrl = String(parsed.url ?? '').trim();
      overrideKey = String(parsed.anonKey ?? '').trim();
    }
  } catch {
    // ignore storage errors
  }

  const runtime = window.__SSK_CONFIG__;
  const url = overrideUrl || String(runtime?.SUPABASE_URL ?? '').trim();
  const anonKey = overrideKey || String(runtime?.SUPABASE_ANON_KEY ?? '').trim();
  const appsScriptUrl = String(runtime?.APPS_SCRIPT_URL ?? '').trim() || undefined;

  if (!isValidSupabaseConfig(url, anonKey)) return null;
  return {
    url: url.replace(/\/+$/, ''),
    anonKey,
    appsScriptUrl,
  };
}

export function mapSupabaseRowToProduct(row: Partial<SupabaseProductRow>): Product | null {
  const id = String(row.id ?? row.code ?? '').trim();
  const code = String(row.code ?? id).trim();
  const name = String(row.name ?? '').trim();
  if (!id || (!code && !name)) return null;

  const rawPrice = Number(row.price);
  const price = Number.isFinite(rawPrice) ? rawPrice : 0;

  return {
    id,
    code,
    name: name || code,
    pkg: String(row.pkg ?? '-').trim() || '-',
    unit: String(row.unit ?? 'ชิ้น').trim() || 'ชิ้น',
    price,
    discount: String(row.discount ?? '0%').trim() || '0%',
    cashPercent: String(row.cash_percent ?? '3%').trim() || '3%',
    note: String(row.note ?? '-').trim() || '-',
    category: String(row.category ?? 'อื่นๆ').trim() || 'อื่นๆ',
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

export function mapProductToSupabaseRow(
  product: Partial<Product>,
  updatedBy = 'Web App'
): Record<string, unknown> | null {
  const rawId = String(product.id ?? product.code ?? '').trim();
  const code = String(product.code ?? '').trim();
  const name = String(product.name ?? '').trim();
  const id = rawId || name;
  if (!id || (!code && !name)) return null;

  const rawPrice = Number(product.price);
  return {
    id,
    code,
    name: name || code,
    pkg: String(product.pkg ?? '-').trim() || '-',
    unit: String(product.unit ?? 'ชิ้น').trim() || 'ชิ้น',
    price: Number.isFinite(rawPrice) ? rawPrice : 0,
    discount: String(product.discount ?? '0%').trim() || '0%',
    cash_percent: String(product.cashPercent ?? '3%').trim() || '3%',
    note: String(product.note ?? '-').trim() || '-',
    category: String(product.category ?? 'อื่นๆ').trim() || 'อื่นๆ',
    updated_by: String(updatedBy || 'Web App').trim(),
    updated_at: new Date().toISOString(),
  };
}

export function buildRealtimeNotificationFromBroadcast(
  payload: SupabaseBroadcastPayload
): RealtimeNotification {
  const timestamp = payload.timestamp || new Date().toISOString();
  const sender = String(payload.sender ?? 'ระบบซิงก์').trim() || 'ระบบซิงก์';
  const actionType = payload.actionType || 'update';
  const fallbackTitle =
    actionType === 'create'
      ? 'เพิ่มสินค้าใหม่'
      : actionType === 'delete'
        ? 'ลบรายการสินค้า'
        : 'อัปเดตรายการสินค้า';
  const title = String(payload.title ?? fallbackTitle).trim() || fallbackTitle;
  const fallbackBody = [payload.code, payload.name].filter(Boolean).join(' - ');
  const message =
    String(payload.body ?? fallbackBody).trim() || 'มีการอัปเดตข้อมูลสินค้าแบบเรียลไทม์';
  const category: NotificationCategory = payload.category || 'product';
  const targetId = payload.targetId || payload.productId || payload.code || undefined;
  const stableId =
    payload.id ||
    `supa-${category}-${actionType}-${targetId || 'item'}-${timestamp}`;

  return {
    id: stableId,
    category,
    action: actionType === 'delete' ? 'deleted' : actionType === 'create' ? 'created' : 'updated',
    title,
    message,
    actor: sender,
    targetId,
    createdAt: timestamp,
    readBy: [],
  };
}

function parseOptionalPrice(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Number(String(raw).replace(/,/g, '').trim());
  return Number.isFinite(num) ? num : null;
}

function formatThaiBahtPrice(val: number): string {
  return val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function buildRealtimeNotificationFromDbChange(
  payload: SupabaseDbChangePayload,
  options?: { previousPrice?: number | null }
): RealtimeNotification | null {
  const eventType = String(payload.eventType ?? '').toUpperCase();
  const record = eventType === 'DELETE' ? payload.old : payload.new;
  if (!record) return null;

  const id = String(record.id ?? record.code ?? '').trim();
  if (!id) return null;

  const code = String(record.code ?? '').trim();
  const name = String(record.name ?? '').trim();
  const updatedBy = String(record.updated_by ?? 'Supabase').trim() || 'Supabase';
  const updatedAt = String(record.updated_at ?? new Date().toISOString());
  const label = [code, name].filter(Boolean).join(' - ') || id;
  const displayName = name || code || id;
  const newPrice = parseOptionalPrice(record.price);
  const oldPrice =
    options?.previousPrice !== undefined && options?.previousPrice !== null
      ? options.previousPrice
      : parseOptionalPrice(payload.old?.price);
  const isFromSheets = updatedBy.toLowerCase() === 'google sheets';

  if (eventType === 'INSERT') {
    return {
      id: `pg-ins-${id}-${updatedAt}`,
      category: 'product',
      action: 'created',
      title: isFromSheets ? 'เพิ่มสินค้าใหม่จากสเปรดชีต' : 'เพิ่มสินค้าใหม่',
      message:
        newPrice !== null
          ? `${displayName} (ราคา ${formatThaiBahtPrice(newPrice)} บาท)`
          : label,
      actor: updatedBy,
      targetId: id,
      createdAt: updatedAt,
      readBy: [],
    };
  }
  if (eventType === 'DELETE') {
    return {
      id: `pg-del-${id}-${updatedAt}`,
      category: 'product',
      action: 'deleted',
      title: isFromSheets ? 'ลบสินค้าในสเปรดชีต' : 'ลบรายการสินค้า',
      message: displayName,
      actor: updatedBy,
      targetId: id,
      createdAt: updatedAt,
      readBy: [],
    };
  }

  if (
    newPrice !== null &&
    oldPrice !== null &&
    Math.abs(newPrice - oldPrice) > 0.0001
  ) {
    return {
      id: `pg-upd-${id}-${updatedAt}`,
      category: 'product',
      action: 'updated',
      title: isFromSheets ? 'แก้ไขราคาสินค้าในสเปรดชีต' : 'แก้ไขราคาสินค้า',
      message: `${displayName} · ราคาใหม่ ${formatThaiBahtPrice(newPrice)} บาท (เดิม ${formatThaiBahtPrice(oldPrice)} บาท)`,
      actor: updatedBy,
      targetId: id,
      createdAt: updatedAt,
      readBy: [],
    };
  }

  return {
    id: `pg-upd-${id}-${updatedAt}`,
    category: 'product',
    action: 'updated',
    title: isFromSheets ? 'อัปเดตสินค้าในสเปรดชีต' : 'อัปเดตสินค้า',
    message:
      newPrice !== null && isFromSheets
        ? `${displayName} (ราคา ${formatThaiBahtPrice(newPrice)} บาท)`
        : label,
    actor: updatedBy,
    targetId: id,
    createdAt: updatedAt,
    readBy: [],
  };
}

export function shouldSkipSelfActor(
  actorName: string | undefined,
  currentUserName: string | undefined,
  currentUsername: string | undefined
): boolean {
  const actor = String(actorName ?? '').trim().toLowerCase();
  if (!actor) return false;
  const nameKey = String(currentUserName ?? '').trim().toLowerCase();
  const userKey = String(currentUsername ?? '').trim().toLowerCase();
  return Boolean((nameKey && actor === nameKey) || (userKey && actor === userKey));
}

export interface SupabaseLiveHandlers {
  onStatusChange?: (status: SupabaseRealtimeStatus) => void;
  onBroadcastAlert?: (notification: RealtimeNotification, payload: SupabaseBroadcastPayload) => void;
  onProductUpsert?: (product: Product, notification: RealtimeNotification | null) => void;
  onProductDelete?: (productId: string, notification: RealtimeNotification | null) => void;
}

let cachedClient: SupabaseClientLike | null = null;
let cachedConfigKey = '';
let activeChannel: SupabaseChannelLike | null = null;
let activeChannelSubscribed = false;

export function shouldUseRealtimeChannelSend(
  hasChannel: boolean,
  isSubscribed: boolean
): boolean {
  return Boolean(hasChannel && isSubscribed);
}

let supabaseSdkLoadInjected = false;

function ensureSupabaseSdkLoaded(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.supabase?.createClient || supabaseSdkLoadInjected) return;
  if (!readSupabaseConfig()) return;
  const existing = document.querySelector<HTMLScriptElement>(
    'script[data-ssk-supabase-sdk="true"], script[src*="@supabase/supabase-js"]'
  );
  if (existing) {
    supabaseSdkLoadInjected = true;
    return;
  }
  supabaseSdkLoadInjected = true;
  const script = document.createElement('script');
  script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
  script.async = true;
  script.defer = true;
  script.dataset.sskSupabaseSdk = 'true';
  script.onerror = () => {
    supabaseSdkLoadInjected = false;
  };
  (document.head || document.body)?.appendChild(script);
}

function getSupabaseClient(): SupabaseClientLike | null {
  if (typeof window === 'undefined' || !window.supabase?.createClient) {
    return null;
  }
  const config = readSupabaseConfig();
  if (!config) return null;

  const key = `${config.url}|${config.anonKey}`;
  if (cachedClient && cachedConfigKey === key) {
    return cachedClient;
  }

  try {
    cachedClient = window.supabase.createClient(config.url, config.anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
      realtime: {
        heartbeatIntervalMs: 15000,
        params: {
          eventsPerSecond: 20,
        },
      },
    });
    cachedConfigKey = key;
    return cachedClient;
  } catch {
    return null;
  }
}

export function subscribeSupabaseLiveAlerts(
  handlers: SupabaseLiveHandlers
): () => void {
  let cancelled = false;
  let retryTimer: number | null = null;
  let reconnectTimer: number | null = null;
  let activeCleanup: (() => void) | null = null;
  let sdkWaitAttempts = 0;
  let reconnectAttempts = 0;
  let isCurrentlyConnected = false;

  const clearTimers = () => {
    if (retryTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (reconnectTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const scheduleReconnect = (immediate = false) => {
    if (cancelled || reconnectTimer !== null || typeof window === 'undefined') return;
    const delay = immediate
      ? 100
      : Math.min(8000, Math.round(400 * Math.pow(1.8, reconnectAttempts)));
    reconnectAttempts = immediate ? 0 : Math.min(reconnectAttempts + 1, 8);
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      connectNow();
    }, delay);
  };

  const connectNow = () => {
    if (cancelled) return;
    const config = readSupabaseConfig();
    if (!config) {
      handlers.onStatusChange?.('unconfigured');
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      ensureSupabaseSdkLoaded();
      // Deferred CDN script may still be loading; poll fast without blocking paint.
      if (sdkWaitAttempts < 80) {
        sdkWaitAttempts += 1;
        retryTimer = window.setTimeout(connectNow, 50);
      } else {
        handlers.onStatusChange?.('disconnected');
        scheduleReconnect(false);
      }
      return;
    }

    sdkWaitAttempts = 0;
    handlers.onStatusChange?.('connecting');

    if (activeChannel) {
      try {
        void client.removeChannel(activeChannel);
      } catch {
        // ignore cleanup error
      }
      activeChannel = null;
      activeChannelSubscribed = false;
    }

    const channel = client.channel(SUPABASE_LIVE_CHANNEL, {
      config: {
        broadcast: { self: false },
      },
    });

    channel.on('broadcast', { event: SUPABASE_ALERT_EVENT }, (raw) => {
      const payload = ((raw?.payload as SupabaseBroadcastPayload) || raw || {}) as SupabaseBroadcastPayload;
      const notif = buildRealtimeNotificationFromBroadcast(payload);
      handlers.onBroadcastAlert?.(notif, payload);
    });

    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'products' },
      (raw) => {
        const change = raw as unknown as SupabaseDbChangePayload;
        const eventType = String(change.eventType ?? '').toUpperCase();
        const notif = buildRealtimeNotificationFromDbChange(change);

        if (eventType === 'DELETE') {
          const deletedId = String(change.old?.id ?? change.old?.code ?? '').trim();
          if (deletedId) {
            handlers.onProductDelete?.(deletedId, notif);
          }
          return;
        }

        if (change.new) {
          const product = mapSupabaseRowToProduct(change.new);
          if (product) {
            handlers.onProductUpsert?.(product, notif);
          }
        }
      }
    );

    channel.subscribe((status) => {
      if (cancelled || activeChannel !== channel) return;
      if (status === 'SUBSCRIBED') {
        activeChannelSubscribed = true;
        isCurrentlyConnected = true;
        reconnectAttempts = 0;
        handlers.onStatusChange?.('connected');
      } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        activeChannelSubscribed = false;
        isCurrentlyConnected = false;
        handlers.onStatusChange?.('disconnected');
        scheduleReconnect(false);
      } else {
        activeChannelSubscribed = false;
        isCurrentlyConnected = false;
        handlers.onStatusChange?.('connecting');
      }
    });

    activeChannel = channel;
    activeCleanup = () => {
      if (activeChannel === channel) {
        activeChannel = null;
        activeChannelSubscribed = false;
        isCurrentlyConnected = false;
      }
      try {
        void client.removeChannel(channel);
      } catch {
        // ignore cleanup error
      }
    };
  };

  const handleOnline = () => {
    if (!isCurrentlyConnected) {
      scheduleReconnect(true);
    }
  };

  const handleVisibility = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible' && !isCurrentlyConnected) {
      scheduleReconnect(true);
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleOnline);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibility);
  }

  connectNow();

  return () => {
    cancelled = true;
    clearTimers();
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', handleOnline);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibility);
    }
    if (activeCleanup) {
      activeCleanup();
      activeCleanup = null;
    }
  };
}

export async function broadcastRealtimeAlert(
  payload: SupabaseBroadcastPayload
): Promise<boolean> {
  const fullPayload: SupabaseBroadcastPayload = {
    ...payload,
    category: payload.category || 'product',
    targetId: payload.targetId || payload.productId || payload.code,
    id: payload.id || `alert-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: payload.timestamp || new Date().toISOString(),
  };

  if (shouldUseRealtimeChannelSend(Boolean(activeChannel), activeChannelSubscribed) && activeChannel) {
    try {
      const sendResult = await activeChannel.send({
        type: 'broadcast',
        event: SUPABASE_ALERT_EVENT,
        payload: fullPayload as unknown as Record<string, unknown>,
      });
      if (!sendResult || sendResult === 'ok') {
        return true;
      }
    } catch {
      // fall through to ultra-fast REST broadcast fallback
    }
  }

  const config = readSupabaseConfig();
  if (!config) return false;

  try {
    const res = await fetch(`${config.url}/realtime/v1/api/broadcast`, {
      method: 'POST',
      keepalive: true,
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${config.anonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messages: [
          {
            topic: `realtime:${SUPABASE_LIVE_CHANNEL}`,
            event: SUPABASE_ALERT_EVENT,
            payload: fullPayload,
          },
        ],
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function broadcastProductAlert(
  payload: SupabaseBroadcastPayload
): Promise<boolean> {
  return broadcastRealtimeAlert({ ...payload, category: payload.category || 'product' });
}

export async function syncProductRowToSupabase(
  product: Partial<Product>,
  updatedBy = 'Web App'
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const row = mapProductToSupabaseRow(product, updatedBy);
  if (!row) return;
  try {
    await client.from('products').upsert(row, { onConflict: 'id' });
  } catch {
    // Non-blocking mirror sync: never break primary save flow
  }
}

export async function deleteProductRowFromSupabase(
  idOrCode: string
): Promise<void> {
  const client = getSupabaseClient();
  const cleanId = String(idOrCode ?? '').trim();
  if (!client || !cleanId) return;
  try {
    await client.from('products').delete().eq('id', cleanId);
  } catch {
    // Non-blocking mirror sync: never break primary delete flow
  }
}

export async function notifyServiceWorkerAlert(
  notif: RealtimeNotification,
  unreadCount: number,
  iconUrl: string
): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return false;
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const target = reg?.active || navigator.serviceWorker.controller;
    if (!target) return false;
    target.postMessage({
      type: 'SSK_SHOW_NOTIFICATION',
      title: notif.title,
      body: notif.message,
      icon: iconUrl,
      badge: iconUrl,
      badgeCount: Math.max(0, Math.floor(Number(unreadCount) || 0)),
      notificationId: notif.id,
      tag: notif.id ? `ssk-notif-${notif.id}` : SUPABASE_ALERT_TAG,
    });
    return true;
  } catch {
    return false;
  }
}

export async function syncServiceWorkerBadge(unreadCount: number): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  try {
    const normalized = Math.max(0, Math.floor(Number(unreadCount) || 0));
    const reg = await navigator.serviceWorker.getRegistration();
    const target = reg?.active || navigator.serviceWorker.controller;
    if (!target) return;
    if (normalized === 0) {
      target.postMessage({ type: 'SSK_CLEAR_BADGE' });
    } else {
      target.postMessage({ type: 'SSK_SET_BADGE', badgeCount: normalized });
    }
  } catch {
    // ignore
  }
}

export async function clearServiceWorkerBadge(): Promise<void> {
  return syncServiceWorkerBadge(0);
}
