import fs from 'node:fs';
import path from 'node:path';
import WebSocket from 'ws';
import { shouldSkipDuplicatePgAlert } from '../src/shared/notificationHelpers.ts';
import type { RealtimeNotification } from '../src/shared/types.ts';
import {
  SUPABASE_ALERT_EVENT,
  SUPABASE_LIVE_CHANNEL,
  buildRealtimeNotificationFromBroadcast,
  buildRealtimeNotificationFromDbChange,
  isValidSupabaseConfig,
  type SupabaseBroadcastPayload,
  type SupabaseDbChangePayload,
} from '../src/services/supabaseRealtime.ts';

const HEARTBEAT_INTERVAL_MS = 20_000;
const INITIAL_RECONNECT_MS = 1_000;
const MAX_RECONNECT_MS = 30_000;
const MAX_SEEN_IDS = 300;
const TARGET_DEDUP_WINDOW_MS = 4_500;

export interface ServerSupabaseConfig {
  url: string;
  anonKey: string;
}

export function extractSupabaseConfigFromIndexHtml(html: string): ServerSupabaseConfig | null {
  if (!html) return null;
  const urlMatch = html.match(/const\s+SUPABASE_URL\s*=\s*['"]([^'"]+)['"]/);
  const keyMatch = html.match(/const\s+SUPABASE_ANON_KEY\s*=\s*['"]([^'"]+)['"]/);
  const url = urlMatch?.[1]?.trim() || '';
  const anonKey = keyMatch?.[1]?.trim() || '';
  if (!isValidSupabaseConfig(url, anonKey)) return null;
  return { url: url.replace(/\/+$/, ''), anonKey };
}

export function resolveServerSupabaseConfig(): ServerSupabaseConfig | null {
  const envUrl = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const envKey = String(
    process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || ''
  ).trim();
  if (isValidSupabaseConfig(envUrl, envKey)) {
    return { url: envUrl.replace(/\/+$/, ''), anonKey: envKey };
  }

  const candidatePaths = [
    path.resolve(process.cwd(), 'index.html'),
    path.resolve(process.cwd(), 'dist', 'index.html'),
  ];
  for (const htmlPath of candidatePaths) {
    try {
      if (fs.existsSync(htmlPath)) {
        const html = fs.readFileSync(htmlPath, 'utf8');
        const extracted = extractSupabaseConfigFromIndexHtml(html);
        if (extracted) return extracted;
      }
    } catch {
      // try next path
    }
  }
  return null;
}

export function buildSupabaseRealtimeWsUrl(url: string, anonKey: string): string {
  const cleanUrl = url.trim().replace(/\/+$/, '');
  const wsBase = cleanUrl.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://');
  return `${wsBase}/realtime/v1/websocket?apikey=${encodeURIComponent(anonKey)}&vsn=1.0.0`;
}

export function isGoogleSheetsBroadcast(payload: SupabaseBroadcastPayload | null | undefined): boolean {
  if (!payload || typeof payload !== 'object') return false;
  const id = String(payload.id || '').trim().toLowerCase();
  if (id.startsWith('ssk-')) return false;
  if (id.startsWith('gas-')) return true;
  const sender = String(payload.sender || '').trim().toLowerCase();
  return sender === 'google sheets';
}

export function normalizePhoenixPostgresChange(
  rawPayload: Record<string, unknown> | null | undefined
): SupabaseDbChangePayload | null {
  if (!rawPayload || typeof rawPayload !== 'object') return null;
  const data = (
    rawPayload.data && typeof rawPayload.data === 'object' ? rawPayload.data : rawPayload
  ) as Record<string, unknown>;
  const rawType = String(data.type ?? data.eventType ?? '').trim().toUpperCase();
  if (rawType !== 'INSERT' && rawType !== 'UPDATE' && rawType !== 'DELETE') {
    return null;
  }
  const newRec =
    data.record && typeof data.record === 'object'
      ? (data.record as SupabaseDbChangePayload['new'])
      : data.new && typeof data.new === 'object'
        ? (data.new as SupabaseDbChangePayload['new'])
        : null;
  const oldRec =
    data.old_record && typeof data.old_record === 'object'
      ? (data.old_record as SupabaseDbChangePayload['old'])
      : data.old && typeof data.old === 'object'
        ? (data.old as SupabaseDbChangePayload['old'])
        : null;
  return {
    eventType: rawType,
    new: newRec,
    old: oldRec,
  };
}

export function rememberBoundedSet(set: Set<string>, key: string, maxSize = MAX_SEEN_IDS): boolean {
  const clean = String(key || '').trim();
  if (!clean) return false;
  if (set.has(clean)) return false;
  set.add(clean);
  if (set.size > maxSize) {
    const oldest = set.values().next().value;
    if (oldest !== undefined) set.delete(oldest);
  }
  return true;
}

export type SupabaseServerListenerStatus =
  | 'unconfigured'
  | 'connecting'
  | 'connected'
  | 'disconnected';

export interface SupabaseServerListenerHandle {
  stop: () => void;
  markHandledId: (id?: string | null) => void;
  markHandledTarget: (targetId?: string | null) => void;
  getStatus: () => SupabaseServerListenerStatus;
}

export function startSupabaseRealtimeListener(options: {
  config?: ServerSupabaseConfig | null;
  onAlert: (notification: RealtimeNotification) => Promise<void> | void;
  lookupPreviousPrice?: (idOrCode: string) => number | null;
}): SupabaseServerListenerHandle {
  const config = options.config !== undefined ? options.config : resolveServerSupabaseConfig();
  const seenIds = new Set<string>();
  const recentBroadcastTargets = new Map<string, number>();

  let status: SupabaseServerListenerStatus = config ? 'connecting' : 'unconfigured';
  let ws: WebSocket | null = null;
  let heartbeatTimer: NodeJS.Timeout | null = null;
  let reconnectTimer: NodeJS.Timeout | null = null;
  let reconnectAttempt = 0;
  let refCounter = 1;
  let stopped = false;

  const markHandledId = (id?: string | null) => {
    const clean = String(id || '').trim();
    if (clean) rememberBoundedSet(seenIds, clean);
  };

  const markHandledTarget = (targetId?: string | null) => {
    const key = String(targetId || '').trim().toLowerCase();
    if (!key) return;
    const now = Date.now();
    recentBroadcastTargets.set(key, now);
    if (recentBroadcastTargets.size > 150) {
      for (const [k, ts] of recentBroadcastTargets.entries()) {
        if (now - ts > TARGET_DEDUP_WINDOW_MS * 2) {
          recentBroadcastTargets.delete(k);
        }
      }
    }
  };

  const clearTimers = () => {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const scheduleReconnect = () => {
    if (stopped || !config) return;
    clearTimers();
    const delay = Math.min(
      MAX_RECONNECT_MS,
      INITIAL_RECONNECT_MS * Math.pow(2, Math.min(reconnectAttempt, 5))
    );
    reconnectAttempt += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
    reconnectTimer.unref?.();
  };

  const handleAlertCandidate = (notif: RealtimeNotification | null) => {
    if (!notif || !notif.id) return;
    if (!rememberBoundedSet(seenIds, notif.id)) return;
    void Promise.resolve(options.onAlert(notif)).catch((err) => {
      console.warn('Supabase listener failed to process alert:', err);
    });
  };

  const connect = () => {
    if (stopped || !config) return;
    clearTimers();
    status = 'connecting';

    const topic = `realtime:${SUPABASE_LIVE_CHANNEL}`;
    const wsUrl = buildSupabaseRealtimeWsUrl(config.url, config.anonKey);
    const socket = new WebSocket(wsUrl);
    ws = socket;

    socket.on('open', () => {
      if (stopped || ws !== socket) return;
      reconnectAttempt = 0;

      const joinMsg = {
        topic,
        event: 'phx_join',
        payload: {
          config: {
            broadcast: { self: false, ack: false },
            presence: { key: '' },
            postgres_changes: [
              { event: '*', schema: 'public', table: 'products' },
            ],
          },
        },
        ref: String(refCounter++),
      };
      socket.send(JSON.stringify(joinMsg));

      heartbeatTimer = setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(
            JSON.stringify({
              topic: 'phoenix',
              event: 'heartbeat',
              payload: {},
              ref: String(refCounter++),
            })
          );
        }
      }, HEARTBEAT_INTERVAL_MS);
      heartbeatTimer.unref?.();
    });

    socket.on('message', (raw) => {
      if (stopped || ws !== socket) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw)) as Record<string, unknown>;
      } catch {
        return;
      }

      const eventName = String(msg.event || '');
      const msgTopic = String(msg.topic || '');
      const outerPayload =
        msg.payload && typeof msg.payload === 'object'
          ? (msg.payload as Record<string, unknown>)
          : {};

      if (eventName === 'phx_reply' && msgTopic === topic) {
        if (outerPayload.status === 'ok') {
          status = 'connected';
        }
        return;
      }

      if (eventName === 'broadcast' && msgTopic === topic) {
        const innerEvent = String(outerPayload.event || '');
        if (innerEvent !== SUPABASE_ALERT_EVENT) return;
        const alertPayload = (
          outerPayload.payload && typeof outerPayload.payload === 'object'
            ? outerPayload.payload
            : outerPayload
        ) as SupabaseBroadcastPayload;

        const targetId =
          alertPayload.targetId || alertPayload.productId || alertPayload.code || '';
        if (targetId) {
          markHandledTarget(targetId);
        }

        if (!isGoogleSheetsBroadcast(alertPayload)) {
          if (alertPayload.id) markHandledId(alertPayload.id);
          return;
        }

        const notif = buildRealtimeNotificationFromBroadcast(alertPayload);
        handleAlertCandidate(notif);
        return;
      }

      if (eventName === 'postgres_changes' && msgTopic === topic) {
        const change = normalizePhoenixPostgresChange(outerPayload);
        if (!change) return;
        const rowId = String(change.new?.id ?? change.new?.code ?? change.old?.id ?? '').trim();
        const previousPrice =
          rowId && options.lookupPreviousPrice ? options.lookupPreviousPrice(rowId) : null;
        const notif = buildRealtimeNotificationFromDbChange(change, { previousPrice });
        if (!notif) return;
        if (shouldSkipDuplicatePgAlert(recentBroadcastTargets, notif.targetId)) {
          return;
        }
        // Only relay direct DB edits or Google Sheets rows; web app mutations already dispatch push
        const updatedBy = String(notif.actor || '').trim().toLowerCase();
        if (updatedBy && updatedBy !== 'google sheets' && updatedBy !== 'supabase') {
          return;
        }
        handleAlertCandidate(notif);
      }
    });

    socket.on('error', () => {
      status = 'disconnected';
    });

    socket.on('close', () => {
      if (ws === socket) ws = null;
      status = 'disconnected';
      scheduleReconnect();
    });
  };

  if (config) {
    connect();
  }

  return {
    stop: () => {
      stopped = true;
      clearTimers();
      if (ws) {
        try {
          ws.close();
        } catch {
          // ignore close errors
        }
        ws = null;
      }
      status = 'disconnected';
    },
    markHandledId,
    markHandledTarget,
    getStatus: () => status,
  };
}
