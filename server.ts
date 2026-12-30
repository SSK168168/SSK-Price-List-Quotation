import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { resolveGasPushSecret, verifyGasWebhookSecret } from './server/gasPushSecret.ts';
import {
  ServiceAccountTokenProvider,
  sanitizeSheetsErrorMessage,
} from './server/googleServiceAccount.ts';
import {
  SheetsApiError,
  createNewSpreadsheetWithData,
  inspectSpreadsheet,
  pullDataFromSpreadsheet,
  pushDataToSpreadsheet,
  type SyncTargetKey,
} from './server/sheetsSync.ts';
import {
  PushNotificationService,
  isValidPushEndpoint,
  isValidPushSubscriptionInput,
  isValidPushUsername,
} from './server/pushService.ts';
import { isAllowedPushOrigin, pushCorsMiddleware } from './server/pushCors.ts';
import {
  compressPreencodedJsonCached,
  createStaticGzipMiddleware,
  sendJsonWithOptionalGzip,
} from './server/httpCompression.ts';
import { GasMirrorService } from './server/gasMirror.ts';
import { startSupabaseRealtimeListener } from './server/supabaseRealtimeListener.ts';
import { pathToFileURL } from 'node:url';
import { store as defaultStore, DataStore } from './server/store.ts';
import {
  DEFAULT_SESSION_TTL_MS,
  RENEWED_SESSION_TOKEN_HEADER,
  SESSION_TOKEN_HEADER,
  hashSessionToken,
  isSessionTokenRevoked,
  resolveSessionSecret,
  revokeSessionToken,
  shouldRenewSessionToken,
  signSessionToken,
  verifySessionToken,
} from './server/sessionToken.ts';
import { canAccessBackorders, canViewBackorderRecords } from './src/shared/backorderUtils.ts';
import { canDeleteAuditLogs, canViewAuditLogs } from './src/shared/auditLog.ts';
import {
  canAssignCustomerOwners,
  canDeleteNotificationsRole,
  canViewBackorder,
  canViewCustomer,
  canViewNotification,
  canViewQuotation,
  filterAuditLogsForActor,
  filterBackordersForActor,
  filterCustomersForActor,
  filterNotificationsForActor,
  filterQuotationsForActor,
  isPrivilegedRole,
} from './src/shared/ownershipRules.ts';
import { filterCustomersByOwner } from './src/shared/customerOwnerFilter.ts';
import {
  buildExportFilename,
  buildSafeContentDisposition,
  parseImageExportDataUrl,
} from './src/shared/exportImage.ts';
import { computeUnreadCount } from './src/shared/notificationHelpers.ts';
import { resolveTabMapping } from './src/shared/sheetsSchema.ts';
import type {
  ActiveUserPresence,
  AuditLogEntry,
  BackorderRecord,
  Customer,
  QuotationRecord,
  RealtimeNotification,
  ServerWsMessage,
  SheetsSyncConfig,
  SheetsTabMapping,
  UserRole,
} from './src/shared/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';
const SESSION_COOKIE_NAME = 'ssk_session';

interface TrackedClient {
  ws: WebSocket;
  username: string;
  name: string;
  role: UserRole;
  connectedAt: string;
  tokenHash: string;
  tokenVersion: number;
  isAlive: boolean;
}

export interface StartServerOptions {
  store?: DataStore;
  port?: number;
  sessionSecret?: string;
  disableVite?: boolean;
  disableBackgroundSync?: boolean;
  gasMirrorUrl?: string | null;
  wsHeartbeatIntervalMs?: number;
}

export async function startServer(options: StartServerOptions = {}) {
  const store = options.store ?? defaultStore;
  const sessionSecret = options.sessionSecret || resolveSessionSecret();
  const listenPort = options.port ?? PORT;
  const app = express();
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (isProd) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });
  const standardJsonParser = express.json({ limit: '2mb' });
  const largeJsonParser = express.json({ limit: '25mb' });
  app.use((req, res, next) => {
    if (
      req.method === 'POST' &&
      (req.path === '/api/export-file' ||
        req.path === '/api/backorders' ||
        req.path === '/api/products/import-csv')
    ) {
      largeJsonParser(req, res, next);
      return;
    }
    standardJsonParser(req, res, next);
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true, perMessageDeflate: true });
  server.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '').split('?')[0];
    if (pathname === '/ws') {
      const rawOrigin = req.headers.origin;
      const origin = Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
      if (origin) {
        const rawFwdHost = req.headers['x-forwarded-host'];
        const rawHost = req.headers.host;
        const requestHost =
          (Array.isArray(rawFwdHost) ? rawFwdHost[0] : rawFwdHost) ||
          (Array.isArray(rawHost) ? rawHost[0] : rawHost) ||
          '';
        if (!isAllowedPushOrigin(origin, { requestHost })) {
          socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
          socket.destroy();
          return;
        }
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } else if (isProd || process.env.DISABLE_HMR === 'true') {
      socket.destroy();
    }
  });
  const clients = new Set<TrackedClient>();
  const serviceAccountProvider = new ServiceAccountTokenProvider();
  const pushService = new PushNotificationService();
  let serverPullInFlight = false;
  let serverPushChain: Promise<void> = Promise.resolve();

  function getOnlineUsers(): ActiveUserPresence[] {
    const byUsername = new Map<string, ActiveUserPresence>();
    for (const c of clients) {
      if (c.ws.readyState === WebSocket.OPEN && c.username) {
        byUsername.set(c.username.toLowerCase(), {
          username: c.username,
          name: c.name,
          role: c.role,
          connectedAt: c.connectedAt,
        });
      }
    }
    return Array.from(byUsername.values());
  }

  function broadcast(message: ServerWsMessage) {
    const encoded = JSON.stringify(message);
    for (const client of clients) {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(encoded);
      }
    }
  }

  function pruneStaleUserSockets(reason = 'Session invalidated') {
    let closedAny = false;
    for (const client of Array.from(clients)) {
      const activeUser = store.getSafeUserByUsername(client.username);
      const activeVersion = activeUser?.tokenVersion ?? 1;
      if (!activeUser || activeVersion !== client.tokenVersion) {
        clients.delete(client);
        closedAny = true;
        try {
          client.ws.close(4001, reason);
        } catch {
          // ignore close errors
        }
      }
    }
    if (closedAny) {
      broadcast({ type: 'presence:updated', payload: getOnlineUsers() });
    }
  }

  function broadcastUsersUpdated() {
    const allSafeUsers = store.getSafeUsers();
    const fullEncoded = JSON.stringify({
      type: 'users:updated',
      payload: allSafeUsers,
    } satisfies ServerWsMessage);
    for (const client of clients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      if (client.role === 'Super Admin') {
        client.ws.send(fullEncoded);
        continue;
      }
      const selfUser = allSafeUsers.find(
        (u) => u.username.toLowerCase() === client.username.toLowerCase()
      );
      client.ws.send(
        JSON.stringify({
          type: 'users:updated',
          payload: selfUser ? [selfUser] : [],
        } satisfies ServerWsMessage)
      );
    }
  }

  function getBroadcastCacheKey(client: Pick<TrackedClient, 'username' | 'role'>): string {
    return isPrivilegedRole(client.role)
      ? '__privileged__'
      : `${client.role}:${client.username.toLowerCase()}`;
  }

  function broadcastCustomersForClients(customers: readonly Customer[]) {
    const encodedByKey = new Map<string, string>();
    for (const client of clients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      const key = getBroadcastCacheKey(client);
      let encoded = encodedByKey.get(key);
      if (encoded === undefined) {
        const filtered = filterCustomersForActor(client, customers);
        encoded = JSON.stringify({
          type: 'customers:updated',
          payload: filtered,
        } satisfies ServerWsMessage);
        encodedByKey.set(key, encoded);
      }
      client.ws.send(encoded);
    }
  }

  function broadcastQuotationsForClients(
    quotations: readonly QuotationRecord[],
    customers: readonly Customer[]
  ) {
    const encodedByKey = new Map<string, string>();
    for (const client of clients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      const key = getBroadcastCacheKey(client);
      let encoded = encodedByKey.get(key);
      if (encoded === undefined) {
        const filtered = filterQuotationsForActor(client, quotations, customers);
        encoded = JSON.stringify({
          type: 'quotations:updated',
          payload: filtered,
        } satisfies ServerWsMessage);
        encodedByKey.set(key, encoded);
      }
      client.ws.send(encoded);
    }
  }

  function broadcastBackordersForClients(
    backorders: readonly BackorderRecord[],
    customers: readonly Customer[]
  ) {
    const encodedByKey = new Map<string, string>();
    for (const client of clients) {
      if (client.ws.readyState !== WebSocket.OPEN || !canViewBackorderRecords(client.role)) continue;
      const key = getBroadcastCacheKey(client);
      let encoded = encodedByKey.get(key);
      if (encoded === undefined) {
        const filtered = filterBackordersForActor(client, backorders, customers);
        encoded = JSON.stringify({
          type: 'backorders:updated',
          payload: filtered,
        } satisfies ServerWsMessage);
        encodedByKey.set(key, encoded);
      }
      client.ws.send(encoded);
    }
  }

  function broadcastNotificationsForClients(
    notifications: readonly RealtimeNotification[],
    snap = store.getSnapshot()
  ) {
    const encodedByKey = new Map<string, string>();
    for (const client of clients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      const key = getBroadcastCacheKey(client);
      let encoded = encodedByKey.get(key);
      if (encoded === undefined) {
        const filtered = filterNotificationsForActor(client, notifications, snap);
        encoded = JSON.stringify({
          type: 'notifications:updated',
          payload: filtered,
        } satisfies ServerWsMessage);
        encodedByKey.set(key, encoded);
      }
      client.ws.send(encoded);
    }
  }

  function broadcastToAuditRoles(
    auditLogs: readonly AuditLogEntry[],
    snap = store.getSnapshot()
  ) {
    const encodedByKey = new Map<string, string>();
    for (const client of clients) {
      if (client.ws.readyState !== WebSocket.OPEN || !canViewAuditLogs(client.role)) continue;
      const key = getBroadcastCacheKey(client);
      let encoded = encodedByKey.get(key);
      if (encoded === undefined) {
        const filtered = filterAuditLogsForActor(client, auditLogs, snap);
        encoded = JSON.stringify({
          type: 'auditLogs:updated',
          payload: filtered,
        } satisfies ServerWsMessage);
        encodedByKey.set(key, encoded);
      }
      client.ws.send(encoded);
    }
  }

  function broadcastAssignableUsers() {
    const assignable = store.getAssignableUsers();
    const encoded = JSON.stringify({
      type: 'assignableUsers:updated',
      payload: assignable,
    } satisfies ServerWsMessage);
    for (const client of clients) {
      if (client.ws.readyState === WebSocket.OPEN && canAssignCustomerOwners(client.role)) {
        client.ws.send(encoded);
      }
    }
  }

  const syncPrefixCache = new Map<string, string>();
  const MAX_SYNC_PREFIX_CACHE = 16;

  function buildSyncPayloadForActor(actor: { username: string; role: UserRole }) {
    const onlineUsers = getOnlineUsers();
    const onlineKey = onlineUsers
      .map((u) => u.username.trim().toLowerCase())
      .sort()
      .join(',');
    const saConfigured = serviceAccountProvider.getPublicStatus().configured ? 1 : 0;
    const baseKey = `sync:v2:rev=${store.getRevision()}:user=${actor.username.toLowerCase()}:role=${actor.role}:sa=${saConfigured}`;
    let basePrefix = syncPrefixCache.get(baseKey);
    if (basePrefix !== undefined) {
      // Refresh LRU position
      syncPrefixCache.delete(baseKey);
      syncPrefixCache.set(baseKey, basePrefix);
    } else {
      const snap = store.getSnapshot();
      const visibleCustomers = filterCustomersForActor(actor, snap.customers);
      const visibleQuotations = filterQuotationsForActor(actor, snap.quotations, snap.customers);
      const visibleNotifications = filterNotificationsForActor(actor, snap.notifications, snap);
      const basePayload: Record<string, unknown> = {
        success: true,
        products: snap.products,
        customers: visibleCustomers,
        quotations: visibleQuotations,
        categoryRules: snap.categoryRules,
        notifications: visibleNotifications,
        sheetsConfig: snap.sheetsConfig,
        serviceAccount: serviceAccountProvider.getPublicStatus(),
        currentUser: store.getSafeUserByUsername(actor.username),
      };
      if (canViewBackorderRecords(actor.role)) {
        basePayload.backorders = filterBackordersForActor(actor, snap.backorders, snap.customers);
      }
      if (canViewAuditLogs(actor.role)) {
        basePayload.auditLogs = filterAuditLogsForActor(actor, snap.auditLogs, snap);
      }
      if (canAssignCustomerOwners(actor.role)) {
        basePayload.assignableUsers = store.getAssignableUsers();
      }
      if (actor.role === 'Super Admin') {
        basePayload.users = store.getSafeUsersForAdmin();
      }
      const baseJson = JSON.stringify(basePayload);
      basePrefix = baseJson.slice(0, -1);
      if (syncPrefixCache.size >= MAX_SYNC_PREFIX_CACHE) {
        const oldestPrefix = syncPrefixCache.keys().next().value;
        if (oldestPrefix !== undefined) syncPrefixCache.delete(oldestPrefix);
      }
      syncPrefixCache.set(baseKey, basePrefix);
    }

    const preencodedJson = `${basePrefix},"onlineUsers":${JSON.stringify(onlineUsers)}}`;
    const cacheKey = `${baseKey}:online=${onlineKey}`;
    return { payload: null as unknown, preencodedJson, cacheKey };
  }

  let prewarmInFlight = false;
  async function prewarmSyncGzipCache() {
    if (prewarmInFlight) return;
    prewarmInFlight = true;
    try {
      const activeUsers = store
        .getSafeUsers()
        .filter((u) => u.status === 'Active')
        .slice(0, 4);
      for (const u of activeUsers) {
        const { preencodedJson, cacheKey } = buildSyncPayloadForActor({
          username: u.username,
          role: u.role,
        });
        await compressPreencodedJsonCached(preencodedJson, cacheKey);
      }
    } catch {
      // ignore prewarm failures
    } finally {
      prewarmInFlight = false;
    }
  }

  const gasMirror = new GasMirrorService({
    gasUrl: options.gasMirrorUrl,
    store,
    isServiceAccountConfigured: () => serviceAccountProvider.getPublicStatus().configured,
    stateFilePath:
      options.gasMirrorUrl === null
        ? null
        : path.resolve(process.cwd(), 'data', 'gas-mirror-queue.json'),
    onMutationDropped: (info) => {
      const notif = store.addNotification({
        category: 'system',
        action: 'status',
        title: 'ซิงค์ข้อมูลไป Google Sheets ไม่สำเร็จ',
        message: `${info.label}: ${info.message} (ค้างในคิว ${info.deadLetterCount} รายการ)`,
        actor: 'System',
      });
      broadcastNotificationsForClients(store.getSnapshot().notifications);
      emitRealtimeNotification(notif, { excludeUsername: '' });
    },
    onSnapshotApplied: (applied) => {
      const nextSnap = store.getSnapshot();
      if (applied.productsUpdated) {
        broadcast({ type: 'products:updated', payload: nextSnap.products });
      }
      if (applied.customersUpdated) {
        broadcastCustomersForClients(nextSnap.customers);
      }
      if (applied.quotationsUpdated) {
        broadcastQuotationsForClients(nextSnap.quotations, nextSnap.customers);
      }
      if (applied.backordersUpdated) {
        broadcastBackordersForClients(nextSnap.backorders, nextSnap.customers);
      }
      if (applied.categoryRulesUpdated) {
        broadcast({
          type: 'categoryRules:updated',
          payload: nextSnap.categoryRules,
        });
      }
      if (applied.usersUpdated) {
        pruneStaleUserSockets();
        broadcastUsersUpdated();
        broadcastAssignableUsers();
      }
      if (applied.notificationsUpdated) {
        broadcastNotificationsForClients(nextSnap.notifications, nextSnap);
      }
      if (applied.auditLogsUpdated) {
        broadcastToAuditRoles(nextSnap.auditLogs, nextSnap);
      }
      if (applied.sheetsConfigUpdated) {
        broadcast({ type: 'sheets:status', payload: nextSnap.sheetsConfig });
      }
      void prewarmSyncGzipCache();
    },
    onMutationConflict: () => {
      void gasMirror.pullNow(undefined, true);
    },
  });

  const gasPushSecret = resolveGasPushSecret();
  const seenExternalAlertIds = new Set<string>();
  const markExternalAlertSeen = (id: string) => {
    const clean = String(id || '').trim();
    if (!clean) return false;
    if (seenExternalAlertIds.has(clean)) return false;
    seenExternalAlertIds.add(clean);
    if (seenExternalAlertIds.size > 300) {
      const oldest = seenExternalAlertIds.values().next().value;
      if (oldest !== undefined) seenExternalAlertIds.delete(oldest);
    }
    return true;
  };

  async function processExternalGoogleSheetsAlert(raw: {
    id?: string;
    createdAt?: string;
    category: RealtimeNotification['category'];
    action: RealtimeNotification['action'];
    title: string;
    message: string;
    actor: string;
    targetId?: string;
  }) {
    const notifId = String(raw.id || `gas-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
      .trim()
      .slice(0, 128);
    if (!markExternalAlertSeen(notifId)) {
      const existing = store.getSnapshot().notifications.find((n) => n.id === notifId);
      return {
        notification: existing || null,
        duplicate: true,
        recipients: 0,
        sent: 0,
        failed: 0,
        removedExpired: 0,
      };
    }

    const savedNotif = store.addNotification({
      id: notifId,
      createdAt: raw.createdAt,
      category: raw.category,
      action: raw.action,
      title: raw.title,
      message: raw.message,
      actor: raw.actor,
      targetId: raw.targetId,
    });

    const snap = store.getSnapshot();
    const newMsg = JSON.stringify({
      type: 'notification:new',
      payload: savedNotif,
    } satisfies ServerWsMessage);
    for (const client of clients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      if (raw.category === 'backorder' && !canViewBackorderRecords(client.role)) continue;
      if (!canViewNotification(client, savedNotif, snap)) continue;
      client.ws.send(newMsg);
    }

    const allNotifications = snap.notifications;
    const rawActorKey = String(raw.actor || '').trim().toLowerCase();
    const matchedActorUser = store
      .getUsersForAdmin()
      .find(
        (u) =>
          u.username.trim().toLowerCase() === rawActorKey ||
          u.name.trim().toLowerCase() === rawActorKey
      );
    const excludeUsername = matchedActorUser?.username || raw.actor;
    const pushResult = await pushService.sendNotification(savedNotif, {
      excludeUsername,
      backorderOnly: raw.category === 'backorder',
      getUserRole: (username) =>
        store.getUserRole(username) || (isValidPushUsername(username) ? 'Sale' : null),
      canReceive: (username, role) =>
        canViewNotification({ username, role }, savedNotif, snap),
      getUnreadCount: (username) => {
        const userRole = store.getUserRole(username) || 'Sale';
        return computeUnreadCount(
          filterNotificationsForActor({ username, role: userRole }, allNotifications, snap),
          username
        );
      },
    });

    return { notification: savedNotif, duplicate: false, ...pushResult };
  }

  const supabaseListener = options.disableBackgroundSync
    ? {
        markHandledId: () => undefined,
        markHandledTarget: () => undefined,
        getStatus: () => ({ enabled: false }),
      }
    : startSupabaseRealtimeListener({
        lookupPreviousPrice: (idOrCode) => {
          const needle = String(idOrCode || '').trim();
          if (!needle) return null;
          const found = store
            .getSnapshot()
            .products.find((p) => p.id === needle || p.code === needle);
          return found && typeof found.price === 'number' && Number.isFinite(found.price)
            ? found.price
            : null;
        },
        onAlert: async (notif) => {
          await processExternalGoogleSheetsAlert({
            id: notif.id,
            createdAt: notif.createdAt,
            category: notif.category,
            action: notif.action,
            title: notif.title,
            message: notif.message,
            actor: notif.actor || 'Google Sheets',
            targetId: notif.targetId,
          });
        },
      });

  function emitRealtimeNotification(
    notification: RealtimeNotification | undefined,
    optionsParam?: { excludeUsername?: string; backorderOnly?: boolean }
  ) {
    if (!notification) return;
    supabaseListener.markHandledId(notification.id);
    if (notification.targetId) {
      supabaseListener.markHandledTarget(notification.targetId);
    }
    const snap = store.getSnapshot();
    const encoded = JSON.stringify({
      type: 'notification:new',
      payload: notification,
    } satisfies ServerWsMessage);
    for (const client of clients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      if (optionsParam?.backorderOnly && !canViewBackorderRecords(client.role)) continue;
      if (!canViewNotification(client, notification, snap)) continue;
      client.ws.send(encoded);
    }

    const allNotifications = snap.notifications;
    const rawActor = String(optionsParam?.excludeUsername ?? notification.actor ?? '').trim().toLowerCase();
    const matchedActorUser = store
      .getUsersForAdmin()
      .find(
        (u) =>
          u.username.trim().toLowerCase() === rawActor ||
          u.name.trim().toLowerCase() === rawActor
      );
    void pushService.sendNotification(notification, {
      excludeUsername: matchedActorUser?.username || optionsParam?.excludeUsername || notification.actor,
      backorderOnly: optionsParam?.backorderOnly,
      getUserRole: (username) => store.getUserRole(username) || (isValidPushUsername(username) ? 'Sale' : null),
      canReceive: (username, role) =>
        canViewNotification({ username, role }, notification, snap),
      getUnreadCount: (username) => {
        const userRole = store.getUserRole(username) || 'Sale';
        return computeUnreadCount(
          filterNotificationsForActor({ username, role: userRole }, allNotifications, snap),
          username
        );
      },
    });
  }

  function sendWsSnapshot(
    ws: WebSocket,
    actor: { username: string; role: UserRole }
  ) {
    const snap = store.getSnapshot();
    const initMsg: ServerWsMessage = {
      type: 'snapshot',
      payload: {
        products: snap.products,
        customers: filterCustomersForActor(actor, snap.customers),
        quotations: filterQuotationsForActor(actor, snap.quotations, snap.customers),
        categoryRules: snap.categoryRules,
        notifications: filterNotificationsForActor(actor, snap.notifications, snap),
        sheetsConfig: snap.sheetsConfig,
        ...(canViewBackorderRecords(actor.role)
          ? { backorders: filterBackordersForActor(actor, snap.backorders, snap.customers) }
          : {}),
        ...(canViewAuditLogs(actor.role)
          ? { auditLogs: filterAuditLogsForActor(actor, snap.auditLogs, snap) }
          : {}),
        ...(canAssignCustomerOwners(actor.role)
          ? { assignableUsers: store.getAssignableUsers() }
          : {}),
        onlineUsers: getOnlineUsers(),
      },
    };
    ws.send(JSON.stringify(initMsg));
  }

  const wsHeartbeatMs =
    typeof options.wsHeartbeatIntervalMs === 'number' && options.wsHeartbeatIntervalMs > 0
      ? options.wsHeartbeatIntervalMs
      : 30_000;
  const wsHeartbeatTimer = setInterval(() => {
    let removedAny = false;
    for (const client of Array.from(clients)) {
      if (client.ws.readyState !== WebSocket.OPEN || !client.isAlive) {
        clients.delete(client);
        removedAny = true;
        try {
          client.ws.terminate();
        } catch {
          // ignore terminate errors
        }
        continue;
      }
      client.isAlive = false;
      try {
        client.ws.ping();
      } catch {
        clients.delete(client);
        removedAny = true;
        try {
          client.ws.terminate();
        } catch {
          // ignore terminate errors
        }
      }
    }
    if (removedAny) {
      broadcast({ type: 'presence:updated', payload: getOnlineUsers() });
    }
  }, wsHeartbeatMs);
  if (typeof wsHeartbeatTimer.unref === 'function') {
    wsHeartbeatTimer.unref();
  }

  wss.on('connection', (ws, _req) => {
    let authenticated = false;
    let tracked: TrackedClient | null = null;
    const authTimer = setTimeout(() => {
      if (!authenticated) {
        try {
          ws.close(4001, 'Unauthorized session token');
        } catch {
          // ignore close errors
        }
      }
    }, 5000);

    ws.on('pong', () => {
      if (tracked) {
        tracked.isAlive = true;
      }
    });

    ws.on('message', (rawData) => {
      if (authenticated) return;
      let parsed: Record<string, unknown> | null = null;
      try {
        const text = typeof rawData === 'string' ? rawData : rawData.toString('utf8');
        if (text.length > 8192) {
          clearTimeout(authTimer);
          ws.close(4001, 'Unauthorized session token');
          return;
        }
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        clearTimeout(authTimer);
        ws.close(4001, 'Unauthorized session token');
        return;
      }

      if (!parsed || parsed.type !== 'auth' || typeof parsed.token !== 'string') {
        clearTimeout(authTimer);
        ws.close(4001, 'Unauthorized session token');
        return;
      }

      const token = parsed.token.trim();
      const verified = verifySessionToken(token, { secret: sessionSecret });
      const revoked = token ? isSessionTokenRevoked(token) : false;
      const storeUser = verified.valid && !revoked ? store.getSafeUserByUsername(verified.username) : null;
      const expectedVersion = storeUser?.tokenVersion ?? 1;
      const tokenVersion = verified.valid ? (verified.tokenVersion ?? 1) : -1;
      if (!verified.valid || revoked || !storeUser || tokenVersion !== expectedVersion) {
        clearTimeout(authTimer);
        ws.close(4001, 'Unauthorized session token');
        return;
      }

      authenticated = true;
      clearTimeout(authTimer);
      tracked = {
        ws,
        username: storeUser.username,
        name: storeUser.name,
        role: storeUser.role,
        connectedAt: new Date().toISOString(),
        tokenHash: hashSessionToken(token),
        tokenVersion: expectedVersion,
        isAlive: true,
      };
      clients.add(tracked);

      if (!parsed.skipSnapshot) {
        sendWsSnapshot(ws, { username: storeUser.username, role: storeUser.role });
      }
      broadcast({ type: 'presence:updated', payload: getOnlineUsers() });
    });

    ws.on('close', () => {
      clearTimeout(authTimer);
      if (tracked && clients.delete(tracked)) {
        broadcast({ type: 'presence:updated', payload: getOnlineUsers() });
      }
    });

    ws.on('error', () => {
      clearTimeout(authTimer);
      if (tracked) {
        clients.delete(tracked);
      }
    });
  });

  function readSessionCookie(req: express.Request): string {
    const rawCookie = String(req.header('cookie') || '').trim();
    if (!rawCookie) return '';
    for (const part of rawCookie.split(';')) {
      const eqIdx = part.indexOf('=');
      if (eqIdx <= 0) continue;
      const name = part.slice(0, eqIdx).trim();
      if (name !== SESSION_COOKIE_NAME) continue;
      const val = part.slice(eqIdx + 1).trim();
      try {
        return decodeURIComponent(val);
      } catch {
        return val;
      }
    }
    return '';
  }

  function extractSessionToken(req: express.Request): { token: string; fromCookie: boolean } {
    const headerToken = String(req.header(SESSION_TOKEN_HEADER) || '').trim();
    if (headerToken) {
      return { token: headerToken, fromCookie: false };
    }
    const cookieToken = readSessionCookie(req).trim();
    if (cookieToken) {
      return { token: cookieToken, fromCookie: true };
    }
    return { token: '', fromCookie: false };
  }

  function isAllowedCookieStateChangeRequest(req: express.Request): boolean {
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      return true;
    }
    const origin = String(req.header('origin') || '').trim();
    if (origin) {
      const requestHost = String(req.header('x-forwarded-host') || req.header('host') || '');
      return isAllowedPushOrigin(origin, { requestHost });
    }
    const fetchSite = String(req.header('sec-fetch-site') || '').trim().toLowerCase();
    if (fetchSite && fetchSite === 'cross-site') {
      return false;
    }
    return true;
  }

  function buildSessionCookieHeader(token: string, req: express.Request, clear = false): string {
    const fwdProto = String(req.header('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
    const isHttps = req.secure || fwdProto === 'https';
    const secureAttr = isHttps ? '; Secure' : '';
    if (clear) {
      return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureAttr}`;
    }
    const maxAgeSec = Math.max(60, Math.floor(DEFAULT_SESSION_TTL_MS / 1000));
    return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secureAttr}`;
  }

  function getActor(req: express.Request): { username: string; role: UserRole } | null {
    const { token, fromCookie } = extractSessionToken(req);
    if (!token || isSessionTokenRevoked(token)) return null;
    if (fromCookie && !isAllowedCookieStateChangeRequest(req)) return null;
    const verified = verifySessionToken(token, { secret: sessionSecret });
    if (!verified.valid) return null;
    const activeUser = store.getSafeUserByUsername(verified.username);
    if (!activeUser || activeUser.status !== 'Active') return null;
    if ((verified.tokenVersion ?? 1) !== (activeUser.tokenVersion ?? 1)) {
      return null;
    }
    const res = req.res;
    if (
      res &&
      !res.headersSent &&
      !res.locals?.sskSessionRenewed &&
      req.path !== '/api/auth/logout' &&
      req.path !== '/api/auth/login' &&
      shouldRenewSessionToken(verified.iat)
    ) {
      const renewed = signSessionToken({
        username: activeUser.username,
        role: activeUser.role,
        tokenVersion: activeUser.tokenVersion,
        secret: sessionSecret,
      });
      res.setHeader(RENEWED_SESSION_TOKEN_HEADER, renewed.token);
      res.setHeader('Set-Cookie', buildSessionCookieHeader(renewed.token, req, false));
      res.locals.sskSessionRenewed = true;
    }
    return { username: activeUser.username, role: activeUser.role };
  }

  const LOGIN_WINDOW_MS = 15 * 60 * 1000;
  const LOGIN_MAX_FAILURES = 10;
  const LOGIN_MAX_KEYS = 5000;
  const loginFailureMap = new Map<string, number[]>();

  function getLoginAttemptKey(req: express.Request, username: unknown): string {
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown').trim();
    const userKey = String(username || '').trim().toLowerCase().slice(0, 64);
    return `${ip}:${userKey}`;
  }

  function isLoginRateLimited(key: string, now = Date.now()): boolean {
    const list = (loginFailureMap.get(key) || []).filter((ts) => now - ts < LOGIN_WINDOW_MS);
    if (list.length === 0) {
      loginFailureMap.delete(key);
      return false;
    }
    loginFailureMap.set(key, list);
    return list.length >= LOGIN_MAX_FAILURES;
  }

  function recordLoginFailure(key: string, now = Date.now()): void {
    const list = (loginFailureMap.get(key) || []).filter((ts) => now - ts < LOGIN_WINDOW_MS);
    list.push(now);
    loginFailureMap.set(key, list);
    if (loginFailureMap.size > LOGIN_MAX_KEYS) {
      const oldestKey = loginFailureMap.keys().next().value;
      if (typeof oldestKey === 'string') loginFailureMap.delete(oldestKey);
    }
  }

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', backend: 'express' });
  });

  // Auth
  app.post('/api/auth/login', async (req, res) => {
    const { username, password } = req.body || {};
    const attemptKey = getLoginAttemptKey(req, username);
    if (isLoginRateLimited(attemptKey)) {
      res.status(429).json({
        success: false,
        message: 'เข้าสู่ระบบผิดพลาดเกินจำนวนที่กำหนด กรุณารอ 15 นาทีแล้วลองใหม่อีกครั้ง',
      });
      return;
    }
    let result = store.authenticate(username, password);
    if (!result.success && gasMirror.isEnabled()) {
      const gasAuth = await gasMirror.verifyLoginWithGas(
        String(username || ''),
        String(password || '')
      );
      if (gasAuth.success) {
        result = store.authenticate(username, password);
      }
    }
    if (!result.success) {
      recordLoginFailure(attemptKey);
      res.status(401).json(result);
      return;
    }
    loginFailureMap.delete(attemptKey);
    const signed = signSessionToken({
      username: result.user.username,
      role: result.user.role,
      tokenVersion: result.user.tokenVersion,
      secret: sessionSecret,
    });
    res.setHeader('Set-Cookie', buildSessionCookieHeader(signed.token, req, false));
    res.json({
      ...result,
      sessionToken: signed.token,
      sessionExpiresAt: signed.expiresAt,
      onlineUsers: getOnlineUsers(),
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const { token } = extractSessionToken(req);
    if (token) {
      const verified = verifySessionToken(token, { secret: sessionSecret });
      if (verified.valid) {
        revokeSessionToken(token, verified.exp);
        const tokenHash = hashSessionToken(token);
        for (const client of Array.from(clients)) {
          if (client.tokenHash === tokenHash) {
            clients.delete(client);
            try {
              client.ws.close(4001, 'Logged out');
            } catch {
              // ignore close error
            }
          }
        }
      }
    }
    res.setHeader('Set-Cookie', buildSessionCookieHeader('', req, true));
    res.json({ success: true, onlineUsers: getOnlineUsers() });
  });

  // Initial sync / snapshot (fast in-memory + cached gzipped; Google Sheets pull runs asynchronously unless waitSheets=1)
  app.get('/api/sync', async (req, res) => {
    const actor = getActor(req);
    if (!actor) {
      res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบ' });
      return;
    }
    const rawOwnerQuery = typeof req.query.owner === 'string' ? req.query.owner.trim() : '';
    if (rawOwnerQuery && !canAssignCustomerOwners(actor.role)) {
      res.status(403).json({
        success: false,
        message: 'เฉพาะ Admin หรือ Super Admin เท่านั้นที่กรองผู้รับผิดชอบได้',
      });
      return;
    }
    if (
      serviceAccountProvider.getPublicStatus().configured &&
      store.getSheetsConfig()?.autoSyncEnabled
    ) {
      if (req.query.waitSheets === '1') {
        await runServerSheetsPullCycle(actor.username, false);
      } else if (req.query.fresh === '1') {
        void runServerSheetsPullCycle(actor.username, false);
      }
    } else if (gasMirror.isEnabled()) {
      if (req.query.waitSheets === '1') {
        await gasMirror.pullNow(actor.username, true);
      } else if (req.query.fresh === '1') {
        void gasMirror.pullNow(actor.username, false);
      }
    }
    const { payload, preencodedJson, cacheKey } = buildSyncPayloadForActor(actor);
    await sendJsonWithOptionalGzip(req, res, payload, cacheKey, preencodedJson);
  });

  app.get('/api/sync/status', (req, res) => {
    const actor = getActor(req);
    if (!actor || (actor.role !== 'Super Admin' && actor.role !== 'Admin')) {
      res.status(403).json({ success: false, message: 'เฉพาะ Admin หรือ Super Admin เท่านั้น' });
      return;
    }
    const status = gasMirror.getStatus();
    res.json({
      success: true,
      ...status,
      deadLetters: gasMirror.getDeadLetterMutations().map((m) => ({
        label: m.label,
        path: m.path,
        lastError: m.lastError || '',
        failedAt: m.failedAt || '',
      })),
    });
  });

  app.post('/api/sync/retry-dead-letters', (req, res) => {
    const actor = getActor(req);
    if (!actor || (actor.role !== 'Super Admin' && actor.role !== 'Admin')) {
      res.status(403).json({ success: false, message: 'เฉพาะ Admin หรือ Super Admin เท่านั้น' });
      return;
    }
    const retriedCount = gasMirror.retryDeadLetterMutations();
    res.json({
      success: true,
      retriedCount,
      ...gasMirror.getStatus(),
    });
  });

  // Products
  app.post('/api/products', (req, res) => {
    const actor = getActor(req);
    if (!actor || (actor.role !== 'Super Admin' && actor.role !== 'Admin')) {
      res.status(403).json({ success: false, message: 'ไม่มีสิทธิ์เพิ่มรายการสินค้า' });
      return;
    }
    const result = store.addProduct(req.body || {}, actor.username);
    if (!result.success) {
      res.status(400).json(result);
      return;
    }
    const snap = store.getSnapshot();
    broadcast({ type: 'products:updated', payload: snap.products });
    emitRealtimeNotification(snap.notifications[0], { excludeUsername: actor.username });
    queueServerAutoPush(['products'], actor.role);
    gasMirror.enqueueMutation({
      method: 'POST',
      path: '/api/products',
      body: { ...(req.body || {}), id: result.product.id },
      username: actor.username,
      label: `addProduct:${result.product.code}`,
    });
    res.json(result);
  });

  app.get('/api/audit-logs', async (req, res) => {
    const actor = getActor(req);
    if (!actor || !canViewAuditLogs(actor.role)) {
      res.status(403).json({
        success: false,
        message: 'ไม่มีสิทธิ์เข้าถึงประวัติการแก้ไข',
      });
      return;
    }
    const snap = store.getSnapshot();
    await sendJsonWithOptionalGzip(req, res, {
      success: true,
      auditLogs: filterAuditLogsForActor(actor, store.getAuditLogs(), snap),
    });
  });

  app.delete('/api/audit-logs/:id', async (req, res) => {
    const actor = getActor(req);
    if (!actor || !canDeleteAuditLogs(actor.role)) {
      res.status(403).json({
        success: false,
        message: 'เฉพาะ Super Admin เท่านั้นที่สามารถลบประวัติการแก้ไขได้',
      });
      return;
    }
    const { id } = req.params;
    const auditLogs = store.deleteAuditLog(id);
    broadcastToAuditRoles(auditLogs);
    gasMirror.enqueueMutation({
      method: 'DELETE',
      path: `/api/audit-logs/${encodeURIComponent(id)}`,
      body: {},
      username: actor.username,
      label: `deleteAuditLog:${id}`,
    });
    res.json({
      success: true,
      auditLogs,
    });
  });

  app.delete('/api/audit-logs', async (req, res) => {
    const actor = getActor(req);
    if (!actor || !canDeleteAuditLogs(actor.role)) {
      res.status(403).json({
        success: false,
        message: 'เฉพาะ Super Admin เท่านั้นที่สามารถลบประวัติการแก้ไขได้',
      });
      return;
    }
    const targetId = typeof req.query.id === 'string' && req.query.id ? req.query.id : undefined;
    const auditLogs = targetId ? store.deleteAuditLog(targetId) : store.clearAuditLogs();
    broadcastToAuditRoles(auditLogs);
    gasMirror.enqueueMutation({
      method: 'DELETE',
      path: targetId ? `/api/audit-logs/${encodeURIComponent(targetId)}` : '/api/audit-logs',
      body: {},
      username: actor.username,
      label: targetId ? `deleteAuditLog:${targetId}` : 'clearAuditLogs',
    });
    res.json({
      success: true,
      auditLogs,
    });
  });

  // Short-lived in-memory export file relay for reliable cross-browser / mobile / iframe downloads
  const pendingExportFiles = new Map<
    string,
    {
      buffer: Buffer;
      mimeType: 'image/jpeg' | 'image/png';
      filename: string;
      expiresAt: number;
    }
  >();

  const pruneExpiredExportFiles = () => {
    const now = Date.now();
    for (const [key, item] of pendingExportFiles.entries()) {
      if (item.expiresAt <= now) {
        pendingExportFiles.delete(key);
      }
    }
    while (pendingExportFiles.size > 40) {
      const oldestKey = pendingExportFiles.keys().next().value;
      if (!oldestKey) break;
      pendingExportFiles.delete(oldestKey);
    }
  };

  app.post('/api/export-file', (req, res) => {
    const actor = getActor(req);
    if (!actor) {
      res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบก่อนส่งออกไฟล์' });
      return;
    }
    const rawDataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
    const rawFilename = typeof req.body?.filename === 'string' ? req.body.filename : 'QT';
    const parsed = parseImageExportDataUrl(rawDataUrl);
    if (!parsed) {
      res.status(400).json({ success: false, message: 'ข้อมูลรูปภาพไม่ถูกต้อง' });
      return;
    }
    const buffer = Buffer.from(parsed.base64, 'base64');
    if (buffer.length === 0 || buffer.length > 15 * 1024 * 1024) {
      res.status(400).json({ success: false, message: 'ขนาดไฟล์รูปภาพเกินกำหนด' });
      return;
    }
    const format = parsed.mimeType === 'image/png' ? 'png' : 'jpeg';
    const safeName = buildExportFilename(rawFilename, format, 'QT');
    pruneExpiredExportFiles();
    const token = crypto.randomBytes(16).toString('hex');
    pendingExportFiles.set(token, {
      buffer,
      mimeType: parsed.mimeType,
      filename: safeName,
      expiresAt: Date.now() + 120_000,
    });
    res.json({
      success: true,
      token,
      filename: safeName,
      downloadUrl: `/api/export-file/${token}`,
    });
  });

  app.get('/api/export-file/:token', (req, res) => {
    pruneExpiredExportFiles();
    const token = String(req.params.token || '').trim();
    if (!/^[a-f0-9]{16,64}$/.test(token)) {
      res.status(404).send('File not found or expired');
      return;
    }
    const entry = pendingExportFiles.get(token);
    if (!entry || entry.expiresAt <= Date.now()) {
      pendingExportFiles.delete(token);
      res.status(404).send('File not found or expired');
      return;
    }
    res.setHeader('Content-Type', entry.mimeType);
    res.setHeader('Content-Disposition', buildSafeContentDisposition(entry.filename, 'QT.jpg'));
    res.setHeader('Content-Length', String(entry.buffer.length));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(entry.buffer);
  });

  app.put('/api/products/:id', (req, res) => {
    const actor = getActor(req);
    if (!actor || (actor.role !== 'Super Admin' && actor.role !== 'Admin')) {
      res.status(403).json({ success: false, message: 'ไม่มีสิทธิ์แก้ไขรายการสินค้า' });
      return;
    }
    const prevTopAuditId = store.getAuditLogs()[0]?.id;
    const result = store.updateProduct(req.params.id, req.body || {}, actor.username);
    if (!result.success) {
      res.status(400).json(result);
      return;
    }
    const snap = store.getSnapshot();
    broadcast({ type: 'products:updated', payload: snap.products });
    if (snap.auditLogs[0]?.id && snap.auditLogs[0].id !== prevTopAuditId) {
      broadcastToAuditRoles(snap.auditLogs);
    }
    emitRealtimeNotification(snap.notifications[0], { excludeUsername: actor.username });
    queueServerAutoPush(['products'], actor.role);
    gasMirror.enqueueMutation({
      method: 'PUT',
      path: `/api/products/${encodeURIComponent(req.params.id)}`,
      body: { ...(req.body || {}), code: result.product.code },
      username: actor.username,
      label: `updateProduct:${result.product.code}`,
    });
    res.json({
      ...result,
      ...(canViewAuditLogs(actor.role) ? { auditLogs: snap.auditLogs } : {}),
    });
  });

  app.delete('/api/products/:id', (req, res) => {
    const actor = getActor(req);
    if (!actor || (actor.role !== 'Super Admin' && actor.role !== 'Admin')) {
      res.status(403).json({ success: false, message: 'ไม่มีสิทธิ์ลบรายการสินค้า' });
      return;
    }
    const result = store.deleteProduct(req.params.id, actor.username);
    if (!result.success) {
      res.status(404).json(result);
      return;
    }
    const snap = store.getSnapshot();
    broadcast({ type: 'products:updated', payload: snap.products });
    emitRealtimeNotification(snap.notifications[0], { excludeUsername: actor.username });
    queueServerAutoPush(['products'], actor.role);
    gasMirror.enqueueMutation({
      method: 'DELETE',
      path: `/api/products/${encodeURIComponent(req.params.id)}`,
      body: null,
      username: actor.username,
      label: `deleteProduct:${req.params.id}`,
    });
    res.json(result);
  });

  // Customers
  app.get('/api/customers', (req, res) => {
    const actor = getActor(req);
    if (!actor) {
      res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบ' });
      return;
    }
    const rawOwnerQuery = typeof req.query.owner === 'string' ? req.query.owner.trim() : '';
    if (rawOwnerQuery && !canAssignCustomerOwners(actor.role)) {
      res.status(403).json({
        success: false,
        message: 'เฉพาะ Admin หรือ Super Admin เท่านั้นที่กรองผู้รับผิดชอบได้',
      });
      return;
    }
    const snap = store.getSnapshot();
    const visible = canAssignCustomerOwners(actor.role)
      ? rawOwnerQuery
        ? filterCustomersByOwner(snap.customers, rawOwnerQuery)
        : snap.customers
      : filterCustomersForActor(actor, snap.customers);
    res.json({ success: true, customers: visible });
  });

  app.get('/api/customers/:id', (req, res) => {
    const actor = getActor(req);
    if (!actor) {
      res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบ' });
      return;
    }
    const key = String(req.params.id || '').trim().toLowerCase();
    const target = store
      .getSnapshot()
      .customers.find((c) => c.id.toLowerCase() === key || c.code.toLowerCase() === key);
    if (!target) {
      res.status(404).json({ success: false, message: 'ไม่พบข้อมูลลูกค้า' });
      return;
    }
    if (!canViewCustomer(actor, target)) {
      res.status(403).json({
        success: false,
        message: 'ไม่มีสิทธิ์เข้าถึงข้อมูลลูกค้าของพนักงานขายท่านอื่น',
      });
      return;
    }
    res.json({ success: true, customer: target });
  });

  app.post('/api/customers', async (req, res) => {
    const actor = getActor(req);
    if (!actor) {
      res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบ' });
      return;
    }
    const prevTopAuditId = store.getAuditLogs()[0]?.id;
    const reqBody = req.body || {};
    const reqCode = String(reqBody.code || '').trim().toLowerCase();
    const reqName = String(reqBody.name || '').trim().toLowerCase();
    const prevCustomer = store.getSnapshot().customers.find(
      (c) =>
        (reqBody.id && c.id === reqBody.id) ||
        (reqCode && c.code.toLowerCase() === reqCode) ||
        (reqName && c.name.toLowerCase() === reqName)
    );
    const rawSyncMode = reqBody.syncQuotationsMode;
    const syncQuotationsMode =
      rawSyncMode === 'none' || rawSyncMode === 'fill_and_changed' || rawSyncMode === 'overwrite'
        ? rawSyncMode
        : 'fill_and_changed';
    const result = store.upsertCustomer(reqBody, actor.username, false, { syncQuotationsMode });
    if (!result.success) {
      res.status(result.forbidden ? 403 : 400).json(result);
      return;
    }
    const snap = store.getSnapshot();
    const quotesTouched = Boolean(result.ownerChanged || (result.syncedQuotationsCount && result.syncedQuotationsCount > 0));
    broadcastCustomersForClients(snap.customers);
    if (quotesTouched) {
      broadcastQuotationsForClients(snap.quotations, snap.customers);
    }
    if (result.ownerChanged) {
      broadcastBackordersForClients(snap.backorders, snap.customers);
    }
    if (snap.auditLogs[0]?.id && snap.auditLogs[0].id !== prevTopAuditId) {
      broadcastToAuditRoles(snap.auditLogs, snap);
    }
    emitRealtimeNotification(snap.notifications[0], { excludeUsername: actor.username });
    const pushTargets: Array<'customers' | 'quotations' | 'backorders'> = ['customers'];
    if (quotesTouched) pushTargets.push('quotations');
    if (result.ownerChanged) pushTargets.push('backorders');
    queueServerAutoPush(pushTargets, actor.role);
    const mirrorBody: Record<string, unknown> = {
      ...reqBody,
      syncQuotationsMode,
      compactResponse: !quotesTouched,
    };
    if (canAssignCustomerOwners(actor.role) && reqBody.ownerUsername !== undefined) {
      mirrorBody.ownerUsername = result.customer.ownerUsername ?? '';
    }
    if (prevCustomer) {
      if (prevCustomer.code && prevCustomer.code !== result.customer.code) {
        mirrorBody.previousCode = prevCustomer.code;
      }
      if (prevCustomer.name && prevCustomer.name !== result.customer.name) {
        mirrorBody.previousName = prevCustomer.name;
      }
      mirrorBody.previousCustomer = {
        code: prevCustomer.code,
        name: prevCustomer.name,
        branch: prevCustomer.branch || '',
        address: prevCustomer.address || '',
        taxId: prevCustomer.taxId || '',
        phone: prevCustomer.phone || '',
        shipping: prevCustomer.shipping || '',
        paymentTerm: prevCustomer.paymentTerm || '',
      };
    }
    gasMirror.enqueueMutation({
      method: 'POST',
      path: '/api/customers',
      body: mirrorBody,
      username: actor.username,
      label: `upsertCustomer:${result.customer.code}`,
    });
    const payload: Record<string, unknown> = {
      ...result,
      ...(canViewAuditLogs(actor.role)
        ? { auditLogs: filterAuditLogsForActor(actor, snap.auditLogs, snap) }
        : {}),
    };
    if (quotesTouched) {
      payload.quotations = filterQuotationsForActor(actor, snap.quotations, snap.customers);
    }
    if (result.ownerChanged) {
      payload.backorders = filterBackordersForActor(actor, snap.backorders, snap.customers);
    }
    await sendJsonWithOptionalGzip(req, res, payload);
  });

  app.post('/api/customers/bulk-assign-owner', async (req, res) => {
    const actor = getActor(req);
    if (!actor) {
      res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบ' });
      return;
    }
    if (!canAssignCustomerOwners(actor.role)) {
      res.status(403).json({
        success: false,
        message: 'เฉพาะ Admin หรือ Super Admin เท่านั้นที่กำหนดผู้รับผิดชอบลูกค้าได้',
      });
      return;
    }
    const customerIds = Array.isArray(req.body?.customerIds) ? req.body.customerIds : [];
    const ownerUsername = String(req.body?.ownerUsername || '').trim();
    const result = store.bulkAssignCustomerOwners({
      customerIds,
      ownerUsername,
      actorUsername: actor.username,
    });
    if (!result.success) {
      res.status(result.forbidden ? 403 : 400).json(result);
      return;
    }
    const snap = store.getSnapshot();
    const selectedIdSet = new Set(customerIds.map((id: unknown) => String(id || '').trim()).filter(Boolean));
    const customerRefs = snap.customers
      .filter((c) => selectedIdSet.has(c.id))
      .map((c) => ({ id: c.id, code: c.code, name: c.name }));
    broadcastCustomersForClients(snap.customers);
    broadcastQuotationsForClients(snap.quotations, snap.customers);
    broadcastBackordersForClients(snap.backorders, snap.customers);
    emitRealtimeNotification(snap.notifications[0], { excludeUsername: actor.username });
    queueServerAutoPush(['customers', 'quotations', 'backorders'], actor.role);
    gasMirror.enqueueMutation({
      method: 'POST',
      path: '/api/customers/bulk-assign-owner',
      body: { customerIds, customerRefs, ownerUsername: result.ownerUsername },
      username: actor.username,
      label: `bulkAssignOwner:${result.assignedCount}`,
    });
    await sendJsonWithOptionalGzip(req, res, result);
  });

  app.delete('/api/customers/:id', async (req, res) => {
    const actor = getActor(req);
    if (!actor || (actor.role !== 'Super Admin' && actor.role !== 'Admin')) {
      res.status(403).json({ success: false, message: 'ไม่มีสิทธิ์ลบข้อมูลลูกค้า' });
      return;
    }
    const targetCust = store.getSnapshot().customers.find((c) => c.id === req.params.id);
    const result = store.deleteCustomer(req.params.id, actor.username);
    if (!result.success) {
      res.status(404).json(result);
      return;
    }
    const snap = store.getSnapshot();
    broadcastCustomersForClients(snap.customers);
    emitRealtimeNotification(snap.notifications[0], { excludeUsername: actor.username });
    queueServerAutoPush(['customers'], actor.role);
    gasMirror.enqueueMutation({
      method: 'DELETE',
      path: `/api/customers/${encodeURIComponent(targetCust?.code || req.params.id)}`,
      body: null,
      username: actor.username,
      label: `deleteCustomer:${req.params.id}`,
    });
    await sendJsonWithOptionalGzip(req, res, result);
  });

  // Quotations
  app.get('/api/quotations/next-number', (req, res) => {
    const actor = getActor(req);
    if (!actor) {
      res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบ' });
      return;
    }
    res.json({ success: true, quoteNumber: store.getNextQuoteNumber() });
  });

  app.get('/api/quotations/:quoteNumber', (req, res) => {
    const actor = getActor(req);
    if (!actor) {
      res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบ' });
      return;
    }
    const snap = store.getSnapshot();
    const target = snap.quotations.find((q) => q.quoteNumber === req.params.quoteNumber);
    if (!target) {
      res.status(404).json({ success: false, message: `ไม่พบใบเสนอราคาเลขที่ ${req.params.quoteNumber}` });
      return;
    }
    if (!canViewQuotation(actor, target, snap.customers)) {
      res.status(403).json({
        success: false,
        message: 'ไม่มีสิทธิ์เข้าถึงใบเสนอราคาของพนักงานขายท่านอื่น',
      });
      return;
    }
    res.json({ success: true, quotation: target });
  });

  app.post('/api/quotations', async (req, res) => {
    const actor = getActor(req);
    if (!actor) {
      res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบ' });
      return;
    }
    const { expectNew, ...quotePayload } = req.body || {};
    const prevTopAuditId = store.getAuditLogs()[0]?.id;
    const result = store.saveQuotation(quotePayload, actor.username, {
      expectNew: Boolean(expectNew),
    });
    if (!result.success) {
      const status = result.forbidden ? 403 : result.conflict ? 409 : 400;
      res.status(status).json(result);
      return;
    }
    const snap = store.getSnapshot();
    broadcastQuotationsForClients(snap.quotations, snap.customers);
    broadcastCustomersForClients(snap.customers);
    if (snap.auditLogs[0]?.id && snap.auditLogs[0].id !== prevTopAuditId) {
      broadcastToAuditRoles(snap.auditLogs, snap);
    }
    emitRealtimeNotification(snap.notifications[0], { excludeUsername: actor.username });
    queueServerAutoPush(['quotations', 'customers'], actor.role);
    gasMirror.enqueueMutation({
      method: 'POST',
      path: '/api/quotations',
      body: {
        ...quotePayload,
        ownerUsername: result.quotation.ownerUsername,
        createdBy: result.quotation.createdBy,
        expectNew: Boolean(expectNew),
        compactResponse: true,
      },
      username: actor.username,
      label: `saveQuotation:${result.quotation.quoteNumber}`,
    });
    await sendJsonWithOptionalGzip(req, res, {
      success: true,
      quotation: result.quotation,
      quotations: filterQuotationsForActor(actor, snap.quotations, snap.customers),
      customers: filterCustomersForActor(actor, snap.customers),
      ...(canViewAuditLogs(actor.role)
        ? { auditLogs: filterAuditLogsForActor(actor, snap.auditLogs, snap) }
        : {}),
    });
  });

  app.delete('/api/quotations/:quoteNumber', async (req, res) => {
    const actor = getActor(req);
    if (!actor) {
      res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบ' });
      return;
    }
    const result = store.deleteQuotation(req.params.quoteNumber, actor.username);
    if (!result.success) {
      res.status(result.forbidden ? 403 : 404).json(result);
      return;
    }
    const snap = store.getSnapshot();
    broadcastQuotationsForClients(snap.quotations, snap.customers);
    broadcastToAuditRoles(snap.auditLogs, snap);
    emitRealtimeNotification(snap.notifications[0], { excludeUsername: actor.username });
    queueServerAutoPush(['quotations'], actor.role);
    gasMirror.enqueueMutation({
      method: 'DELETE',
      path: `/api/quotations/${encodeURIComponent(req.params.quoteNumber)}`,
      body: null,
      username: actor.username,
      label: `deleteQuotation:${req.params.quoteNumber}`,
    });
    await sendJsonWithOptionalGzip(req, res, {
      ...result,
      ...(canViewAuditLogs(actor.role)
        ? { auditLogs: filterAuditLogsForActor(actor, snap.auditLogs, snap) }
        : {}),
    });
  });

  // Backorders (Super Admin & Admin mutate; Sale views only own customer backorders)
  app.get('/api/backorders/:id', (req, res) => {
    const actor = getActor(req);
    if (!actor) {
      res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบ' });
      return;
    }
    const snap = store.getSnapshot();
    const target = snap.backorders.find((b) => b.id === req.params.id);
    if (!target) {
      res.status(404).json({ success: false, message: `ไม่พบรายการค้างส่งรหัส ${req.params.id}` });
      return;
    }
    if (!canViewBackorder(actor, target, snap.customers)) {
      res.status(403).json({
        success: false,
        message: 'ไม่มีสิทธิ์เข้าถึงรายการค้างส่งของลูกค้ารายอื่น',
      });
      return;
    }
    res.json({ success: true, backorder: target });
  });

  app.post('/api/backorders', async (req, res) => {
    const actor = getActor(req);
    if (!actor || !canAccessBackorders(actor.role)) {
      res.status(403).json({
        success: false,
        message: 'เฉพาะ Super Admin และ Admin เท่านั้นที่ใช้งานรายการค้างส่งได้',
      });
      return;
    }
    const result = store.saveBackorder(req.body || {}, actor.username);
    if (!result.success) {
      res.status(400).json(result);
      return;
    }
    const snap = store.getSnapshot();
    broadcastBackordersForClients(snap.backorders, snap.customers);
    emitRealtimeNotification(snap.notifications[0], {
      excludeUsername: actor.username,
      backorderOnly: true,
    });
    queueServerAutoPush(['backorders'], actor.role);
    gasMirror.enqueueMutation({
      method: 'POST',
      path: '/api/backorders',
      body: {
        ...(req.body || {}),
        id: result.backorder.id,
        ownerUsername: result.backorder.ownerUsername,
        compactResponse: true,
      },
      username: actor.username,
      label: `saveBackorder:${result.backorder.id}`,
    });
    await sendJsonWithOptionalGzip(req, res, {
      success: true,
      backorder: result.backorder,
      backorders: filterBackordersForActor(actor, snap.backorders, snap.customers),
    });
  });

  app.delete('/api/backorders/:id', async (req, res) => {
    const actor = getActor(req);
    if (!actor || !canAccessBackorders(actor.role)) {
      res.status(403).json({
        success: false,
        message: 'เฉพาะ Super Admin และ Admin เท่านั้นที่ลบรายการค้างส่งได้',
      });
      return;
    }
    const result = store.deleteBackorder(req.params.id, actor.username);
    if (!result.success) {
      res.status(404).json(result);
      return;
    }
    const snap = store.getSnapshot();
    broadcastBackordersForClients(snap.backorders, snap.customers);
    broadcastToAuditRoles(snap.auditLogs, snap);
    emitRealtimeNotification(snap.notifications[0], {
      excludeUsername: actor.username,
      backorderOnly: true,
    });
    queueServerAutoPush(['backorders'], actor.role);
    gasMirror.enqueueMutation({
      method: 'DELETE',
      path: `/api/backorders/${encodeURIComponent(req.params.id)}`,
      body: null,
      username: actor.username,
      label: `deleteBackorder:${req.params.id}`,
    });
    await sendJsonWithOptionalGzip(req, res, {
      success: true,
      backorders: filterBackordersForActor(actor, snap.backorders, snap.customers),
      auditLogs: filterAuditLogsForActor(actor, snap.auditLogs, snap),
    });
  });

  // Users (Super Admin only)
  app.get('/api/users', (req, res) => {
    const actor = getActor(req);
    if (!actor || actor.role !== 'Super Admin') {
      res.status(403).json({
        success: false,
        message: 'ไม่มีสิทธิ์เข้าถึงข้อมูลผู้ใช้งาน (เฉพาะ Super Admin เท่านั้น)',
      });
      return;
    }
    res.json({ success: true, users: store.getSafeUsersForAdmin() });
  });

  app.post('/api/users', (req, res) => {
    const actor = getActor(req);
    if (!actor || actor.role !== 'Super Admin') {
      res.status(403).json({
        success: false,
        message: 'ไม่มีสิทธิ์จัดการผู้ใช้งาน (เฉพาะ Super Admin เท่านั้น)',
      });
      return;
    }
    const result = store.saveUser(req.body || {}, actor.username);
    if (!result.success) {
      res.status(400).json(result);
      return;
    }
    pruneStaleUserSockets();
    const snap = store.getSnapshot();
    broadcastUsersUpdated();
    broadcastAssignableUsers();
    emitRealtimeNotification(snap.notifications[0], { excludeUsername: actor.username });
    queueServerAutoPush(['users'], actor.role);
    const hasNewPassword = Boolean(String(req.body?.password || '').trim());
    const mirrorUserBody = {
      ...(req.body || {}),
      username: result.user.username,
      ...(hasNewPassword ? { password: result.user.password } : {}),
    };
    if (!hasNewPassword && 'password' in mirrorUserBody) {
      delete (mirrorUserBody as { password?: unknown }).password;
    }
    gasMirror.enqueueMutation({
      method: 'POST',
      path: '/api/users',
      body: mirrorUserBody,
      username: actor.username,
      label: `saveUser:${result.user.username}`,
    });
    const { password: _omittedPassword, ...safeResultUser } = result.user;
    res.json({ success: true, user: safeResultUser, users: store.getSafeUsersForAdmin() });
  });

  app.delete('/api/users/:id', (req, res) => {
    const actor = getActor(req);
    if (!actor || actor.role !== 'Super Admin') {
      res.status(403).json({
        success: false,
        message: 'ไม่มีสิทธิ์ลบบัญชีผู้ใช้งาน (เฉพาะ Super Admin เท่านั้น)',
      });
      return;
    }
    const targetUser = store.getUsersForAdmin().find((u) => u.id === req.params.id);
    const result = store.deleteUser(req.params.id, actor.username);
    if (!result.success) {
      res.status(400).json(result);
      return;
    }
    pruneStaleUserSockets();
    const snap = store.getSnapshot();
    broadcastUsersUpdated();
    broadcastAssignableUsers();
    emitRealtimeNotification(snap.notifications[0], { excludeUsername: actor.username });
    queueServerAutoPush(['users'], actor.role);
    gasMirror.enqueueMutation({
      method: 'DELETE',
      path: `/api/users/${encodeURIComponent(targetUser?.username || req.params.id)}`,
      body: null,
      username: actor.username,
      label: `deleteUser:${req.params.id}`,
    });
    res.json({ success: true, users: store.getSafeUsersForAdmin() });
  });

  // Notifications
  app.post('/api/notifications/read-all', (req, res) => {
    const actor = getActor(req);
    if (!actor) {
      res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบ' });
      return;
    }
    const notifications = store.markAllNotificationsRead(actor.username);
    const snap = store.getSnapshot();
    pushService.syncUserUnreadState(actor.username, { markAllRead: true, unreadCount: 0 });
    broadcastNotificationsForClients(notifications, snap);
    gasMirror.enqueueMutation({
      method: 'POST',
      path: '/api/notifications/read-all',
      body: null,
      username: actor.username,
      label: 'readAllNotifications',
    });
    res.json({
      success: true,
      notifications: filterNotificationsForActor(actor, notifications, snap),
    });
  });

  app.post('/api/notifications/:id/read', (req, res) => {
    const actor = getActor(req);
    if (!actor) {
      res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบ' });
      return;
    }
    const notifications = store.markNotificationRead(req.params.id, actor.username);
    const snap = store.getSnapshot();
    const visibleForActor = filterNotificationsForActor(actor, notifications, snap);
    pushService.syncUserUnreadState(actor.username, {
      readNotificationId: req.params.id,
      unreadCount: computeUnreadCount(visibleForActor, actor.username),
    });
    broadcastNotificationsForClients(notifications, snap);
    gasMirror.enqueueMutation({
      method: 'POST',
      path: `/api/notifications/${encodeURIComponent(req.params.id)}/read`,
      body: null,
      username: actor.username,
      label: `readNotification:${req.params.id}`,
    });
    res.json({ success: true, notifications: visibleForActor });
  });

  app.delete('/api/notifications/:id', (req, res) => {
    const actor = getActor(req);
    if (!actor) {
      res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบ' });
      return;
    }
    if (!canDeleteNotificationsRole(actor.role)) {
      res.status(403).json({
        success: false,
        message: 'เฉพาะ Super Admin เท่านั้นที่ลบรายการแจ้งเตือนได้',
      });
      return;
    }
    const targetId = String(req.params.id || '').trim();
    if (!targetId) {
      res.status(400).json({ success: false, message: 'ไม่พบรหัสรายการแจ้งเตือน' });
      return;
    }
    const notifications = store.deleteNotification(targetId);
    const snap = store.getSnapshot();
    pushService.syncUserUnreadState(actor.username, {
      readNotificationId: targetId,
      unreadCount: computeUnreadCount(notifications, actor.username),
    });
    broadcastNotificationsForClients(notifications, snap);
    gasMirror.enqueueMutation({
      method: 'DELETE',
      path: `/api/notifications/${encodeURIComponent(targetId)}`,
      body: null,
      username: actor.username,
      label: `deleteNotification:${targetId}`,
    });
    res.json({ success: true, notifications });
  });

  app.delete('/api/notifications', (req, res) => {
    const actor = getActor(req);
    if (!actor) {
      res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบ' });
      return;
    }
    if (!canDeleteNotificationsRole(actor.role)) {
      res.status(403).json({
        success: false,
        message: 'เฉพาะ Super Admin เท่านั้นที่ล้างการแจ้งเตือนทั้งหมดได้',
      });
      return;
    }
    const notifications = store.clearNotifications();
    const snap = store.getSnapshot();
    pushService.syncUserUnreadState(actor.username, { cleared: true });
    broadcastNotificationsForClients(notifications, snap);
    gasMirror.enqueueMutation({
      method: 'DELETE',
      path: '/api/notifications',
      body: null,
      username: actor.username,
      label: 'clearNotifications',
    });
    res.json({ success: true, notifications });
  });

  // Web Push (VAPID) for closed-app notifications & accurate unread badge counts
  const pushDispatchTimestamps = new Map<string, number[]>();
  type PushActor = { username: string; role: UserRole; trustedStoreUser: boolean };
  type PushActorAuthResult =
    | { ok: true; actor: PushActor }
    | { ok: false; reason: string; message: string };

  const diagnosePushActor = (req: express.Request): PushActorAuthResult => {
    const { token, fromCookie } = extractSessionToken(req);
    if (!token) {
      return {
        ok: false,
        reason: 'missing',
        message: 'ไม่พบ session token กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่',
      };
    }
    if (isSessionTokenRevoked(token)) {
      return {
        ok: false,
        reason: 'revoked',
        message: 'Session นี้ถูกยกเลิกแล้ว กรุณาเข้าสู่ระบบใหม่',
      };
    }
    if (fromCookie && !isAllowedCookieStateChangeRequest(req)) {
      return {
        ok: false,
        reason: 'origin-denied',
        message: 'Origin ไม่ได้รับอนุญาตสำหรับคำขอนี้',
      };
    }
    const verified = verifySessionToken(token, {
      secret: sessionSecret,
      allowedIssuers: ['ssk-express', 'ssk-gas'],
    });
    if (!verified.valid) {
      if (verified.reason === 'signature') {
        return {
          ok: false,
          reason: 'signature',
          message:
            'รหัสลับไม่ตรงกัน (SESSION_SECRET บน Node ต้องตรงกับ SSK_SESSION_SECRET บน Google Apps Script แล้วล็อกอินใหม่)',
        };
      }
      if (verified.reason === 'expired') {
        return {
          ok: false,
          reason: 'expired',
          message: 'Session หมดอายุเกิน 24 ชั่วโมง กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่',
        };
      }
      return {
        ok: false,
        reason: verified.reason,
        message: 'Session ไม่ถูกต้องหรือรูปแบบไม่ตรงกัน กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่',
      };
    }
    const activeUser = store.getSafeUserByUsername(verified.username);
    if (!activeUser) {
      if (store.hasInactiveUserByUsername(verified.username)) {
        return {
          ok: false,
          reason: 'inactive',
          message: 'บัญชีผู้ใช้งานนี้ถูกระงับการใช้งานแล้ว',
        };
      }
      if (verified.issuer === 'ssk-gas' && isValidPushUsername(verified.username)) {
        return {
          ok: true,
          actor: {
            username: verified.username,
            role: verified.role,
            trustedStoreUser: false,
          },
        };
      }
      return {
        ok: false,
        reason: 'user-not-found',
        message: 'ไม่พบบัญชีผู้ใช้งานนี้บนเซิร์ฟเวอร์แจ้งเตือน กรุณาตรวจสอบการซิงค์ผู้ใช้หรือเข้าสู่ระบบใหม่',
      };
    }
    if ((verified.tokenVersion ?? 1) !== (activeUser.tokenVersion ?? 1)) {
      return {
        ok: false,
        reason: 'token-version',
        message: 'Session ถูกเพิกถอนแล้ว กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่',
      };
    }
    return {
      ok: true,
      actor: {
        username: activeUser.username,
        role: activeUser.role,
        trustedStoreUser: true,
      },
    };
  };

  const resolvePushActor = (req: express.Request): PushActor | null => {
    const auth = diagnosePushActor(req);
    return auth.ok ? auth.actor : null;
  };

  const pushTestTimestamps = new Map<string, number[]>();
  const CLIENT_PUSH_CORS_PATHS = [
    '/api/push/public-key',
    '/api/push/status',
    '/api/push/subscribe',
    '/api/push/unsubscribe',
    '/api/push/badge-sync',
    '/api/push/dispatch',
    '/api/push/test',
  ];
  app.use(CLIENT_PUSH_CORS_PATHS, pushCorsMiddleware);

  app.get('/api/push/public-key', (_req, res) => {
    res.json({
      configured: true,
      publicKey: pushService.getPublicKey(),
    });
  });

  app.get('/api/push/status', (req, res) => {
    const auth = diagnosePushActor(req);
    if (!auth.ok) {
      res.status(401).json({ success: false, subscribed: false, reason: auth.reason, message: auth.message });
      return;
    }
    const actor = auth.actor;
    const endpoint = typeof req.query.endpoint === 'string' ? req.query.endpoint : '';
    const subscribed = endpoint
      ? pushService.hasSubscription(endpoint, actor.username)
      : false;
    res.json({
      success: true,
      subscribed,
      userSubscriptions: pushService.getUserSubscriptionCount(actor.username),
      publicKey: pushService.getPublicKey(),
      totalSubscriptions: pushService.getSubscriptionCount(),
    });
  });

  app.post('/api/push/subscribe', (req, res) => {
    const auth = diagnosePushActor(req);
    if (!auth.ok) {
      console.warn(`[push] Rejected subscribe: unauthorized (401, reason=${auth.reason})`);
      res.status(401).json({ success: false, reason: auth.reason, message: auth.message });
      return;
    }
    const actor = auth.actor;
    const subscription = req.body?.subscription ?? req.body;
    if (!isValidPushSubscriptionInput(subscription)) {
      let hostHint = 'unknown';
      const rawEndpoint =
        subscription && typeof subscription === 'object' && 'endpoint' in subscription
          ? String((subscription as { endpoint?: unknown }).endpoint || '').trim()
          : '';
      try {
        if (rawEndpoint) hostHint = new URL(rawEndpoint).hostname.toLowerCase();
      } catch {
        hostHint = 'invalid-url';
      }
      const hasKeys =
        Boolean(subscription && typeof subscription === 'object' && 'keys' in subscription) &&
        Boolean((subscription as { keys?: { p256dh?: unknown; auth?: unknown } }).keys?.p256dh) &&
        Boolean((subscription as { keys?: { p256dh?: unknown; auth?: unknown } }).keys?.auth);
      const reason = !rawEndpoint
        ? 'ไม่พบ push endpoint จากเบราว์เซอร์'
        : !isValidPushEndpoint(rawEndpoint)
          ? `Push service host ไม่รองรับ (${hostHint})`
          : !hasKeys
            ? 'ข้อมูลกุญแจเข้ารหัส (p256dh/auth) ไม่ครบ'
            : 'ข้อมูลการสมัครแจ้งเตือนไม่ถูกต้อง';
      console.warn(`[push] Rejected subscribe for ${actor.username}: ${reason}`);
      res.status(400).json({ success: false, message: reason });
      return;
    }
    pushService.subscribe(actor.username, subscription);
    res.json({ success: true, totalSubscriptions: pushService.getSubscriptionCount() });
  });

  app.post('/api/push/unsubscribe', (req, res) => {
    const actor = resolvePushActor(req);
    if (!actor) {
      res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบ' });
      return;
    }
    const endpoint = req.body?.endpoint;
    if (!isValidPushEndpoint(endpoint)) {
      res.status(400).json({ success: false, message: 'endpoint ไม่ถูกต้อง' });
      return;
    }
    pushService.unsubscribe(endpoint, actor.username);
    res.json({ success: true });
  });

  app.post('/api/push/badge-sync', (req, res) => {
    const actor = resolvePushActor(req);
    if (!actor) {
      res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบ' });
      return;
    }
    const body = req.body || {};
    const allowClear =
      Boolean(body.cleared) &&
      actor.trustedStoreUser &&
      canDeleteNotificationsRole(actor.role);
    pushService.syncUserUnreadState(actor.username, {
      unreadCount:
        typeof body.unreadCount === 'number' && Number.isFinite(body.unreadCount)
          ? Math.max(0, Math.floor(body.unreadCount))
          : undefined,
      markAllRead: Boolean(body.markAllRead),
      readNotificationId:
        typeof body.readNotificationId === 'string'
          ? body.readNotificationId.slice(0, 128)
          : undefined,
      cleared: allowClear,
    });
    res.json({ success: true });
  });

  app.post('/api/push/dispatch', async (req, res) => {
    const actor = resolvePushActor(req);
    if (!actor) {
      res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบ' });
      return;
    }
    // Simple per-user sliding window rate limit (max 30 dispatches / minute)
    const now = Date.now();
    const key = actor.username.toLowerCase();
    const recent = (pushDispatchTimestamps.get(key) || []).filter((ts) => now - ts < 60_000);
    if (recent.length >= 30) {
      res.status(429).json({ success: false, message: 'ส่งการแจ้งเตือนถี่เกินไป กรุณารอสักครู่' });
      return;
    }
    recent.push(now);
    pushDispatchTimestamps.set(key, recent);

    const raw = req.body?.notification;
    if (!raw || typeof raw !== 'object') {
      res.status(400).json({ success: false, message: 'ข้อมูลการแจ้งเตือนไม่ถูกต้อง' });
      return;
    }
    const allowedCategories = new Set(['product', 'quotation', 'customer', 'backorder', 'user', 'system']);
    const allowedActions = new Set(['created', 'updated', 'deleted', 'status', 'info', 'synced']);
    const category = allowedCategories.has(String(raw.category)) ? raw.category : 'system';
    if (
      actor.role === 'Sale' &&
      (category === 'system' || category === 'user' || category === 'backorder')
    ) {
      res.status(403).json({
        success: false,
        message: 'ไม่มีสิทธิ์ส่งการแจ้งเตือนหมวดหมู่นี้',
      });
      return;
    }
    const action = allowedActions.has(String(raw.action)) ? raw.action : 'updated';
    const title = String(raw.title || 'SSK Price List').trim().slice(0, 120);
    const message = String(raw.message || '').trim().slice(0, 300);
    const notifId = String(raw.id || `push-${now}-${Math.random().toString(36).slice(2, 8)}`).trim().slice(0, 128);
    const notification: RealtimeNotification = {
      id: notifId,
      category,
      action,
      title,
      message,
      actor: actor.username,
      ...(raw.targetId ? { targetId: String(raw.targetId).trim().slice(0, 160) } : {}),
      ...(raw.targetOwnerUsername
        ? { targetOwnerUsername: String(raw.targetOwnerUsername).trim().slice(0, 80) }
        : {}),
      ...(raw.targetCreatedBy
        ? { targetCreatedBy: String(raw.targetCreatedBy).trim().slice(0, 80) }
        : {}),
      createdAt:
        typeof raw.createdAt === 'string' && !Number.isNaN(Date.parse(raw.createdAt))
          ? raw.createdAt
          : new Date().toISOString(),
      readBy: [actor.username.toLowerCase()],
    };

    supabaseListener.markHandledId(notifId);
    if (raw.targetId) {
      supabaseListener.markHandledTarget(String(raw.targetId));
    }

    const snap = store.getSnapshot();
    const result = await pushService.sendNotification(notification, {
      excludeUsername: actor.username,
      backorderOnly: category === 'backorder',
      getUserRole: (username) =>
        store.getUserRole(username) || (isValidPushUsername(username) ? 'Sale' : null),
      canReceive: (username, role) =>
        canViewNotification({ username, role }, notification, snap),
      getUnreadCount: (username) => {
        const userRole = store.getUserRole(username) || 'Sale';
        return computeUnreadCount(
          filterNotificationsForActor({ username, role: userRole }, snap.notifications, snap),
          username
        );
      },
    });

    res.json({ success: true, ...result });
  });

  app.post('/api/push/test', async (req, res) => {
    const actor = resolvePushActor(req);
    if (!actor) {
      res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบ' });
      return;
    }

    const now = Date.now();
    const key = actor.username.toLowerCase();
    const recent = (pushTestTimestamps.get(key) || []).filter((ts) => now - ts < 60_000);
    if (recent.length >= 6) {
      res.status(429).json({
        success: false,
        message: 'ส่งทดสอบถี่เกินไป กรุณารอสักครู่ (สูงสุด 6 ครั้ง/นาที)',
      });
      return;
    }
    recent.push(now);
    pushTestTimestamps.set(key, recent);

    const rawEndpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
    const filterEndpoint = rawEndpoint && isValidPushEndpoint(rawEndpoint) ? rawEndpoint : undefined;
    const rawDelay = Number(req.body?.delaySeconds);
    const delaySeconds = Number.isFinite(rawDelay)
      ? Math.max(0, Math.min(15, Math.floor(rawDelay)))
      : 0;

    const matchingCount = filterEndpoint
      ? pushService.hasSubscription(filterEndpoint, actor.username)
        ? 1
        : 0
      : pushService.getUserSubscriptionCount(actor.username);

    if (matchingCount === 0) {
      res.status(404).json({
        success: false,
        deviceCount: 0,
        sent: 0,
        failed: 0,
        removedExpired: 0,
        statusCodes: [],
        message: 'ไม่พบการลงทะเบียนอุปกรณ์นี้บนเซิร์ฟเวอร์ กรุณากดลองเชื่อมต่อใหม่',
      });
      return;
    }

    const buildTestNotif = (): RealtimeNotification => ({
      id: `push-test-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      category: 'system',
      action: 'info',
      title: 'SSK · ทดสอบการแจ้งเตือน',
      message:
        delaySeconds > 0
          ? `ทดสอบแบบปิดแอปสำเร็จ (หน่วง ${delaySeconds} วินาที) ระบบแจ้งเตือนพื้นหลังทำงานปกติ`
          : 'ทดสอบการแจ้งเตือนนอกแอปสำเร็จ อุปกรณ์นี้รับแจ้งเตือนได้แม้ปิดแอป',
      actor: actor.username,
      createdAt: new Date().toISOString(),
      readBy: [],
    });

    const snap = store.getSnapshot();
    const visibleUnread = computeUnreadCount(
      filterNotificationsForActor(actor, snap.notifications, snap),
      actor.username
    );

    if (delaySeconds > 0) {
      const timer = setTimeout(() => {
        void pushService.sendToUser(actor.username, buildTestNotif(), {
          endpoint: filterEndpoint,
          badgeCount: Math.max(1, visibleUnread),
        });
      }, delaySeconds * 1000);
      if (typeof timer.unref === 'function') {
        timer.unref();
      }
      res.json({
        success: true,
        scheduled: true,
        delaySeconds,
        deviceCount: matchingCount,
        message: `ตั้งเวลาส่งทดสอบแล้วใน ${delaySeconds} วินาที — ปัดแอปออกหรือล็อกหน้าจอได้เลย`,
      });
      return;
    }

    const result = await pushService.sendToUser(actor.username, buildTestNotif(), {
      endpoint: filterEndpoint,
      badgeCount: Math.max(1, visibleUnread),
    });

    res.json({
      success: result.sent > 0,
      scheduled: false,
      delaySeconds: 0,
      deviceCount: result.recipients,
      ...result,
      message:
        result.sent > 0
          ? `ส่งแจ้งเตือนทดสอบสำเร็จไปที่ ${result.sent}/${result.recipients} อุปกรณ์`
          : result.removedExpired > 0
            ? 'Subscription หมดอายุและถูกล้างแล้ว กรุณากดลองเชื่อมต่อใหม่'
            : `ส่งแจ้งเตือนทดสอบไม่สำเร็จ (${result.statusCodes.join(', ') || 'ERR'})`,
    });
  });

  // Admin-only endpoint exposing auto-generated webhook relay credentials (optional backup for GAS)
  app.get('/api/push/gas-relay-config', (req, res) => {
    const actor = getActor(req);
    if (!actor || actor.role !== 'Super Admin') {
      res.status(403).json({
        success: false,
        message: 'ไม่มีสิทธิ์เข้าถึงการตั้งค่า Webhook Relay (เฉพาะ Super Admin เท่านั้น)',
      });
      return;
    }
    const envAppUrl = String(process.env.APP_URL || '').trim().replace(/\/+$/, '');
    const serverUrl =
      envAppUrl && envAppUrl.startsWith('https://')
        ? envAppUrl
        : `${req.protocol}://${req.hostname}`;
    res.json({
      success: true,
      serverUrl,
      webhookUrl: `${serverUrl}/api/push/gas-event`,
      secret: gasPushSecret,
      supabaseListenerStatus: supabaseListener.getStatus(),
    });
  });

  // Google Apps Script webhook relay: persists Sheets alerts to กิจกรรมล่าสุด & sends closed-app Web Push
  app.post('/api/push/gas-event', async (req, res) => {
    const providedSecret = String(req.header('x-gas-webhook-secret') || '').trim();
    if (!verifyGasWebhookSecret(providedSecret, gasPushSecret)) {
      res.status(401).json({
        success: false,
        message: 'Unauthorized webhook request.',
      });
      return;
    }

    if (req.query.verify === '1' || req.body?.verify === true) {
      res.json({
        success: true,
        verified: true,
        totalSubscriptions: pushService.getSubscriptionCount(),
      });
      return;
    }

    const raw =
      req.body && typeof req.body === 'object' && req.body.notification && typeof req.body.notification === 'object'
        ? req.body.notification
        : req.body || {};

    const allowedCategories = new Set(['product', 'quotation', 'customer', 'backorder', 'user', 'system']);
    const allowedActions = new Set(['created', 'updated', 'deleted', 'synced']);
    const rawCategory = String(raw.category || 'product').trim();
    const rawAction = String(raw.action || 'updated').trim();
    const category = (allowedCategories.has(rawCategory) ? rawCategory : 'product') as RealtimeNotification['category'];
    const action = (allowedActions.has(rawAction) ? rawAction : 'updated') as RealtimeNotification['action'];
    const title = String(raw.title || 'อัปเดตสินค้าใน Google Sheets').trim().slice(0, 120);
    const message = String(raw.message || '').trim().slice(0, 300);
    const actor = String(raw.actor || 'Google Sheets').trim().slice(0, 80) || 'Google Sheets';
    const targetId = raw.targetId ? String(raw.targetId).trim().slice(0, 160) : undefined;
    const notifId = String(raw.id || `gas-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
      .trim()
      .slice(0, 128);
    const createdAt =
      typeof raw.createdAt === 'string' && !Number.isNaN(Date.parse(raw.createdAt))
        ? raw.createdAt
        : new Date().toISOString();

    supabaseListener.markHandledId(notifId);
    if (targetId) {
      supabaseListener.markHandledTarget(targetId);
    }

    const outcome = await processExternalGoogleSheetsAlert({
      id: notifId,
      createdAt,
      category,
      action,
      title,
      message,
      actor,
      targetId,
    });

    res.json({ success: true, ...outcome });
  });

  // CSV Price List Import
  app.post('/api/products/import-csv', async (req, res) => {
    const actor = getActor(req);
    if (!actor || (actor.role !== 'Super Admin' && actor.role !== 'Admin')) {
      res.status(403).json({
        success: false,
        message: 'ไม่มีสิทธิ์นำเข้าไฟล์รายการสินค้า',
      });
      return;
    }
    const { csvText, useBundled } = req.body || {};
    const result = useBundled
      ? store.importBundledCsvProducts(actor.username)
      : store.importProductsFromCsv(String(csvText || ''), actor.username);
    if (!result.success) {
      res.status(400).json(result);
      return;
    }
    const snap = store.getSnapshot();
    broadcast({ type: 'products:updated', payload: snap.products });
    emitRealtimeNotification(result.notification, { excludeUsername: actor.username });
    queueServerAutoPush(['products'], actor.role);
    if (!useBundled && typeof csvText === 'string' && csvText.trim()) {
      gasMirror.enqueueMutation({
        method: 'POST',
        path: '/api/products/import-csv',
        body: { csvText },
        username: actor.username,
        label: `importCsv:${result.count}`,
      });
    }
    await sendJsonWithOptionalGzip(req, res, {
      success: true,
      count: result.count,
      products: snap.products,
    });
  });

  // Helper to extract client Bearer token (never persisted to disk) or use server Service Account
  function getBearerToken(req: express.Request): string | null {
    const authHeader = String(req.header('authorization') || '');
    if (!authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    return token || null;
  }

  async function resolveSheetsToken(req?: express.Request): Promise<{
    token: string | null;
    fromServiceAccount: boolean;
  }> {
    if (serviceAccountProvider.getPublicStatus().configured) {
      const saToken = await serviceAccountProvider.getAccessToken();
      if (saToken) {
        return { token: saToken, fromServiceAccount: true };
      }
    }
    const bearer = req ? getBearerToken(req) : null;
    return { token: bearer, fromServiceAccount: false };
  }

  function filterAllowedTargetsForRole(
    requestedTargets: SyncTargetKey[],
    role: UserRole
  ): SyncTargetKey[] {
    return requestedTargets.filter((target) => {
      if (target === 'users') return role === 'Super Admin';
      if (target === 'products' || target === 'backorders') {
        return role === 'Super Admin' || role === 'Admin';
      }
      return target === 'customers' || target === 'quotations';
    });
  }

  function queueServerAutoPush(targets: SyncTargetKey[], actorRole: UserRole) {
    if (!serviceAccountProvider.getPublicStatus().configured) return;
    const config = store.getSheetsConfig();
    if (!config || !config.autoSyncEnabled) return;
    const allowedTargets = filterAllowedTargetsForRole(targets, actorRole);
    if (allowedTargets.length === 0) return;

    serverPushChain = serverPushChain
      .then(async () => {
        const latestConfig = store.getSheetsConfig();
        if (!latestConfig || !latestConfig.autoSyncEnabled) return;
        const token = await serviceAccountProvider.getAccessToken();
        if (!token) return;
        const snap = store.getSnapshot();
        const pushRes = await pushDataToSpreadsheet(
          latestConfig,
          token,
          {
            products: snap.products,
            customers: snap.customers,
            quotations: snap.quotations,
            backorders: snap.backorders,
            users: store.getUsersForAdmin(),
          },
          allowedTargets,
          actorRole === 'Super Admin'
        );
        const partialErr =
          pushRes.failedTargets.length > 0
            ? `ซิงค์ไม่สำเร็จบางส่วน: ${pushRes.failedTargets.map((f) => `${f.target} (${f.error})`).join('; ')}`
            : null;
        const saved = store.setSheetsConfig({
          ...latestConfig,
          tabMapping: pushRes.tabMapping,
          availableTabs: pushRes.availableTabs,
          lastSyncedAt: pushRes.syncedAt,
          lastSyncDirection: 'app-to-sheets',
          lastSyncSummary: pushRes.summary,
          lastError: partialErr,
        });
        broadcast({ type: 'sheets:status', payload: saved });
      })
      .catch((err) => {
        if (err instanceof SheetsApiError && err.status === 401) {
          serviceAccountProvider.invalidate();
        }
        const latestConfig = store.getSheetsConfig();
        if (latestConfig) {
          const saved = store.setSheetsConfig({
            ...latestConfig,
            lastError: sanitizeSheetsErrorMessage(err),
          });
          broadcast({ type: 'sheets:status', payload: saved });
        }
      });
  }

  async function runServerSheetsPullCycle(actorLabel = 'System Auto-Sync', forceApply = false) {
    if (serverPullInFlight) return null;
    if (!serviceAccountProvider.getPublicStatus().configured) return null;
    const config = store.getSheetsConfig();
    if (!config || (!forceApply && !config.autoSyncEnabled)) return null;

    serverPullInFlight = true;
    try {
      const token = await serviceAccountProvider.getAccessToken();
      if (!token) return null;
      const snap = store.getSnapshot();
      const pullRes = await pullDataFromSpreadsheet(
        config,
        token,
        {
          products: snap.products,
          customers: snap.customers,
          quotations: snap.quotations,
          backorders: snap.backorders,
          categoryRules: snap.categoryRules,
          users: store.getUsersForAdmin(),
        },
        true,
        forceApply
      );

      if (pullRes.changed) {
        const applied = store.applySheetsPull({
          products: pullRes.products,
          customers: pullRes.customers,
          quotations: pullRes.quotations,
          backorders: pullRes.backorders,
          categoryRules: pullRes.categoryRules,
          users: pullRes.users,
          summary: pullRes.summary,
          actorUsername: actorLabel,
        });
        const nextSnap = store.getSnapshot();
        if (applied.productsUpdated) {
          broadcast({ type: 'products:updated', payload: nextSnap.products });
        }
        if (applied.customersUpdated) {
          broadcastCustomersForClients(nextSnap.customers);
        }
        if (applied.quotationsUpdated) {
          broadcastQuotationsForClients(nextSnap.quotations, nextSnap.customers);
        }
        if (applied.backordersUpdated) {
          broadcastBackordersForClients(nextSnap.backorders, nextSnap.customers);
        }
        if (applied.categoryRulesUpdated) {
          broadcast({
            type: 'categoryRules:updated',
            payload: nextSnap.categoryRules,
          });
        }
        if (applied.usersUpdated) {
          broadcastUsersUpdated();
          broadcastAssignableUsers();
        }
        if (applied.auditLogsUpdated) {
          broadcastToAuditRoles(nextSnap.auditLogs, nextSnap);
        }
        emitRealtimeNotification(applied.notification);
      }

      const saved = store.setSheetsConfig({
        ...config,
        tabMapping: pullRes.tabMapping,
        availableTabs: pullRes.availableTabs,
        lastSyncedAt: pullRes.syncedAt,
        lastSyncDirection: pullRes.changed ? 'sheets-to-app' : config.lastSyncDirection,
        lastSyncSummary: pullRes.changed ? pullRes.summary : config.lastSyncSummary,
        lastError: null,
      });
      broadcast({ type: 'sheets:status', payload: saved });
      return pullRes;
    } catch (err) {
      if (err instanceof SheetsApiError && err.status === 401) {
        serviceAccountProvider.invalidate();
      }
      const latestConfig = store.getSheetsConfig();
      if (latestConfig) {
        const saved = store.setSheetsConfig({
          ...latestConfig,
          lastError: sanitizeSheetsErrorMessage(err),
        });
        broadcast({ type: 'sheets:status', payload: saved });
      }
      return null;
    } finally {
      serverPullInFlight = false;
    }
  }

  function handleSheetsError(res: express.Response, err: unknown) {
    if (err instanceof SheetsApiError) {
      res.status(err.status).json({
        success: false,
        message: sanitizeSheetsErrorMessage(err),
        needsGoogleAuth: err.needsGoogleAuth,
      });
      return;
    }
    res.status(500).json({
      success: false,
      message: sanitizeSheetsErrorMessage(
        err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการเชื่อมต่อ Google Sheets'
      ),
    });
  }

  // Google Sheets Sync API
  app.get('/api/sheets/status', (req, res) => {
    const actor = getActor(req);
    if (!actor) {
      res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบ' });
      return;
    }
    res.json({
      success: true,
      sheetsConfig: store.getSheetsConfig(),
      serviceAccount: serviceAccountProvider.getPublicStatus(),
    });
  });

  app.post('/api/sheets/inspect', async (req, res) => {
    const actor = getActor(req);
    if (!actor || (actor.role !== 'Super Admin' && actor.role !== 'Admin')) {
      res.status(403).json({
        success: false,
        message: 'เฉพาะ Admin หรือ Super Admin เท่านั้นที่ตั้งค่า Google Sheets ได้',
      });
      return;
    }
    let token: string | null = null;
    try {
      ({ token } = await resolveSheetsToken(req));
    } catch (err) {
      handleSheetsError(res, err);
      return;
    }
    if (!token) {
      res.status(401).json({
        success: false,
        message: 'กรุณากด Sign in with Google ก่อนเชื่อมต่อสเปรดชีต',
        needsGoogleAuth: true,
      });
      return;
    }
    try {
      const info = await inspectSpreadsheet(
        String(req.body?.spreadsheetInput || ''),
        token
      );
      res.json({ success: true, ...info });
    } catch (err) {
      handleSheetsError(res, err);
    }
  });

  app.post('/api/sheets/create', async (req, res) => {
    const actor = getActor(req);
    if (!actor || (actor.role !== 'Super Admin' && actor.role !== 'Admin')) {
      res.status(403).json({
        success: false,
        message: 'เฉพาะ Admin หรือ Super Admin เท่านั้นที่สร้าง Google Sheet ได้',
      });
      return;
    }
    let token: string | null = null;
    try {
      ({ token } = await resolveSheetsToken(req));
    } catch (err) {
      handleSheetsError(res, err);
      return;
    }
    if (!token) {
      res.status(401).json({
        success: false,
        message: 'กรุณากด Sign in with Google ก่อนสร้างสเปรดชีต',
        needsGoogleAuth: true,
      });
      return;
    }
    try {
      const snap = store.getSnapshot();
      const rawUsers = store.getUsersForAdmin();
      const { config, summary } = await createNewSpreadsheetWithData(
        String(req.body?.title || 'SSK Price List & Quotation Database'),
        token,
        {
          products: snap.products,
          customers: snap.customers,
          quotations: snap.quotations,
          backorders: snap.backorders,
          users: rawUsers,
        },
        actor.role === 'Super Admin'
      );
      const saved = store.setSheetsConfig(config);
      const notif = store.addNotification({
        category: 'system',
        action: 'created',
        title: 'เชื่อมต่อ Google Sheets สำเร็จ',
        message: `${actor.username}: ${summary}`,
        actor: actor.username,
      });
      broadcast({ type: 'sheets:status', payload: saved });
      emitRealtimeNotification(notif, { excludeUsername: actor.username });
      res.json({ success: true, sheetsConfig: saved });
    } catch (err) {
      handleSheetsError(res, err);
    }
  });

  app.post('/api/sheets/connect', async (req, res) => {
    const actor = getActor(req);
    if (!actor || (actor.role !== 'Super Admin' && actor.role !== 'Admin')) {
      res.status(403).json({
        success: false,
        message: 'เฉพาะ Admin หรือ Super Admin เท่านั้นที่เชื่อมต่อ Google Sheet ได้',
      });
      return;
    }
    let token: string | null = null;
    try {
      ({ token } = await resolveSheetsToken(req));
    } catch (err) {
      handleSheetsError(res, err);
      return;
    }
    if (!token) {
      res.status(401).json({
        success: false,
        message: 'กรุณากด Sign in with Google ก่อนเชื่อมต่อสเปรดชีต',
        needsGoogleAuth: true,
      });
      return;
    }
    try {
      const { spreadsheetInput, tabMapping, autoSyncEnabled = true, initialDirection = 'pull' } =
        req.body || {};
      const info = await inspectSpreadsheet(String(spreadsheetInput || ''), token);
      const resolvedMapping: SheetsTabMapping = {
        products: tabMapping?.products || info.suggestedMapping.products,
        quotations: tabMapping?.quotations || info.suggestedMapping.quotations,
        customers: tabMapping?.customers || info.suggestedMapping.customers,
        backorders: tabMapping?.backorders || info.suggestedMapping.backorders,
        categoryRules: tabMapping?.categoryRules || info.suggestedMapping.categoryRules,
        users: tabMapping?.users || info.suggestedMapping.users,
      };

      const config: SheetsSyncConfig = {
        spreadsheetId: info.spreadsheetId,
        spreadsheetTitle: info.spreadsheetTitle,
        spreadsheetUrl: info.spreadsheetUrl,
        tabMapping: resolvedMapping,
        availableTabs: info.availableTabs,
        autoSyncEnabled: Boolean(autoSyncEnabled),
        lastSyncedAt: null,
        lastSyncDirection: null,
        lastSyncSummary: null,
        lastError: null,
      };

      if (initialDirection === 'push') {
        const snap = store.getSnapshot();
        const pushRes = await pushDataToSpreadsheet(
          config,
          token,
          {
            products: snap.products,
            customers: snap.customers,
            quotations: snap.quotations,
            backorders: snap.backorders,
            users: store.getUsersForAdmin(),
          },
          actor.role === 'Super Admin'
            ? ['products', 'customers', 'quotations', 'backorders', 'users']
            : ['products', 'customers', 'quotations', 'backorders'],
          actor.role === 'Super Admin'
        );
        config.tabMapping = pushRes.tabMapping;
        config.availableTabs = pushRes.availableTabs;
        config.lastSyncedAt = pushRes.syncedAt;
        config.lastSyncDirection = 'app-to-sheets';
        config.lastSyncSummary = pushRes.summary;
        const notif = store.addNotification({
          category: 'system',
          action: 'updated',
          title: 'เชื่อมต่อและส่งข้อมูลไป Google Sheets สำเร็จ',
          message: `${actor.username}: ${pushRes.summary}`,
          actor: actor.username,
        });
        emitRealtimeNotification(notif, { excludeUsername: actor.username });
      } else {
        const snap = store.getSnapshot();
        const pullRes = await pullDataFromSpreadsheet(
          config,
          token,
          {
            products: snap.products,
            customers: snap.customers,
            quotations: snap.quotations,
            backorders: snap.backorders,
            categoryRules: snap.categoryRules,
            users: store.getUsersForAdmin(),
          },
          actor.role === 'Super Admin',
          true
        );
        config.tabMapping = pullRes.tabMapping;
        config.availableTabs = pullRes.availableTabs;
        config.lastSyncedAt = pullRes.syncedAt;
        config.lastSyncDirection = 'sheets-to-app';
        config.lastSyncSummary = pullRes.summary;
        const applied = store.applySheetsPull({
          products: pullRes.products,
          customers: pullRes.customers,
          quotations: pullRes.quotations,
          backorders: pullRes.backorders,
          categoryRules: pullRes.categoryRules,
          users: pullRes.users,
          summary: pullRes.summary,
          actorUsername: actor.username,
        });
        const nextSnap = store.getSnapshot();
        if (applied.productsUpdated) {
          broadcast({ type: 'products:updated', payload: nextSnap.products });
        }
        if (applied.customersUpdated) {
          broadcastCustomersForClients(nextSnap.customers);
        }
        if (applied.quotationsUpdated) {
          broadcastQuotationsForClients(nextSnap.quotations, nextSnap.customers);
        }
        if (applied.backordersUpdated) {
          broadcastBackordersForClients(nextSnap.backorders, nextSnap.customers);
        }
        if (applied.categoryRulesUpdated) {
          broadcast({
            type: 'categoryRules:updated',
            payload: nextSnap.categoryRules,
          });
        }
        if (applied.usersUpdated) {
          pruneStaleUserSockets();
          broadcastUsersUpdated();
          broadcastAssignableUsers();
        }
        if (applied.auditLogsUpdated) {
          broadcastToAuditRoles(nextSnap.auditLogs, nextSnap);
        }
        emitRealtimeNotification(applied.notification, { excludeUsername: actor.username });
      }

      const saved = store.setSheetsConfig(config);
      broadcast({ type: 'sheets:status', payload: saved });
      res.json({ success: true, sheetsConfig: saved });
    } catch (err) {
      handleSheetsError(res, err);
    }
  });

  app.post('/api/sheets/settings', (req, res) => {
    const actor = getActor(req);
    if (!actor || (actor.role !== 'Super Admin' && actor.role !== 'Admin')) {
      res.status(403).json({
        success: false,
        message: 'ไม่มีสิทธิ์เปลี่ยนการตั้งค่า Google Sheets',
      });
      return;
    }
    const existing = store.getSheetsConfig();
    if (!existing) {
      res.status(404).json({
        success: false,
        message: 'ยังไม่ได้เชื่อมต่อ Google Sheet',
      });
      return;
    }
    const updated: SheetsSyncConfig = {
      ...existing,
      autoSyncEnabled:
        typeof req.body?.autoSyncEnabled === 'boolean'
          ? req.body.autoSyncEnabled
          : existing.autoSyncEnabled,
      tabMapping: req.body?.tabMapping
        ? { ...existing.tabMapping, ...req.body.tabMapping }
        : existing.tabMapping,
    };
    const saved = store.setSheetsConfig(updated);
    broadcast({ type: 'sheets:status', payload: saved });
    res.json({ success: true, sheetsConfig: saved });
  });

  app.delete('/api/sheets/disconnect', (req, res) => {
    const actor = getActor(req);
    if (!actor || (actor.role !== 'Super Admin' && actor.role !== 'Admin')) {
      res.status(403).json({
        success: false,
        message: 'ไม่มีสิทธิ์ยกเลิกการเชื่อมต่อ Google Sheets',
      });
      return;
    }
    store.setSheetsConfig(null);
    const notif = store.addNotification({
      category: 'system',
      action: 'status',
      title: 'ตัดการเชื่อมต่อ Google Sheets',
      message: `${actor.username} ยกเลิกการเชื่อมต่อ Google Sheets อัตโนมัติ`,
      actor: actor.username,
    });
    broadcast({ type: 'sheets:status', payload: null });
    emitRealtimeNotification(notif, { excludeUsername: actor.username });
    res.json({ success: true });
  });

  app.post('/api/sheets/pull', async (req, res) => {
    const actor = getActor(req);
    if (!actor) {
      res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบ' });
      return;
    }
    if (actor.role !== 'Super Admin' && actor.role !== 'Admin') {
      res.status(403).json({
        success: false,
        message: 'ไม่มีสิทธิ์ดึงข้อมูลทั้งระบบจาก Google Sheets (เฉพาะ Admin/Super Admin)',
      });
      return;
    }
    const config = store.getSheetsConfig();
    if (!config) {
      res.status(404).json({
        success: false,
        message: 'ยังไม่ได้เชื่อมต่อ Google Sheet',
      });
      return;
    }
    let token: string | null = null;
    let fromServiceAccount = false;
    try {
      ({ token, fromServiceAccount } = await resolveSheetsToken(req));
    } catch (err) {
      handleSheetsError(res, err);
      return;
    }
    if (!token) {
      res.status(401).json({
        success: false,
        message: 'กรุณากด Sign in with Google เพื่อดึงข้อมูลล่าสุด',
        needsGoogleAuth: true,
      });
      return;
    }
    try {
      const snap = store.getSnapshot();
      const forceApply = Boolean(req.body?.force);
      const pullRes = await pullDataFromSpreadsheet(
        config,
        token,
        {
          products: snap.products,
          customers: snap.customers,
          quotations: snap.quotations,
          backorders: snap.backorders,
          categoryRules: snap.categoryRules,
          users: store.getUsersForAdmin(),
        },
        actor.role === 'Super Admin' || fromServiceAccount,
        forceApply
      );

      if (pullRes.changed) {
        const applied = store.applySheetsPull({
          products: pullRes.products,
          customers: pullRes.customers,
          quotations: pullRes.quotations,
          backorders: pullRes.backorders,
          categoryRules: pullRes.categoryRules,
          users: pullRes.users,
          summary: pullRes.summary,
          actorUsername: actor.username,
        });
        const nextSnap = store.getSnapshot();
        if (applied.productsUpdated) {
          broadcast({ type: 'products:updated', payload: nextSnap.products });
        }
        if (applied.customersUpdated) {
          broadcastCustomersForClients(nextSnap.customers);
        }
        if (applied.quotationsUpdated) {
          broadcastQuotationsForClients(nextSnap.quotations, nextSnap.customers);
        }
        if (applied.backordersUpdated) {
          broadcastBackordersForClients(nextSnap.backorders, nextSnap.customers);
        }
        if (applied.categoryRulesUpdated) {
          broadcast({
            type: 'categoryRules:updated',
            payload: nextSnap.categoryRules,
          });
        }
        if (applied.usersUpdated) {
          broadcastUsersUpdated();
          broadcastAssignableUsers();
        }
        if (applied.auditLogsUpdated) {
          broadcastToAuditRoles(nextSnap.auditLogs, nextSnap);
        }
        emitRealtimeNotification(applied.notification, { excludeUsername: actor.username });
      }

      const nextConfig: SheetsSyncConfig = {
        ...config,
        tabMapping: pullRes.tabMapping,
        availableTabs: pullRes.availableTabs,
        lastSyncedAt: pullRes.syncedAt,
        lastSyncDirection: pullRes.changed
          ? 'sheets-to-app'
          : config.lastSyncDirection,
        lastSyncSummary: pullRes.changed
          ? pullRes.summary
          : config.lastSyncSummary,
        lastError: null,
      };
      const saved = store.setSheetsConfig(nextConfig);
      broadcast({ type: 'sheets:status', payload: saved });
      res.json({
        success: true,
        changed: pullRes.changed,
        summary: pullRes.summary,
        sheetsConfig: saved,
      });
    } catch (err) {
      const errMsg = sanitizeSheetsErrorMessage(
        err instanceof Error ? err.message : 'ไม่สามารถดึงข้อมูลจาก Google Sheets ได้'
      );
      const saved = store.setSheetsConfig({ ...config, lastError: errMsg });
      broadcast({ type: 'sheets:status', payload: saved });
      handleSheetsError(res, err);
    }
  });

  app.post('/api/sheets/push', async (req, res) => {
    const actor = getActor(req);
    if (!actor) {
      res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบ' });
      return;
    }
    const config = store.getSheetsConfig();
    if (!config) {
      res.status(404).json({
        success: false,
        message: 'ยังไม่ได้เชื่อมต่อ Google Sheet',
      });
      return;
    }
    let token: string | null = null;
    try {
      ({ token } = await resolveSheetsToken(req));
    } catch (err) {
      handleSheetsError(res, err);
      return;
    }
    if (!token) {
      res.status(401).json({
        success: false,
        message: 'กรุณากด Sign in with Google เพื่ออัปเดต Google Sheets',
        needsGoogleAuth: true,
      });
      return;
    }

    const requestedTargets: SyncTargetKey[] = Array.isArray(req.body?.targets)
      ? req.body.targets
      : ['products', 'customers', 'quotations'];

    // Enforce RBAC per tab
    const allowedTargets = filterAllowedTargetsForRole(requestedTargets, actor.role);

    if (allowedTargets.length === 0) {
      res.status(403).json({
        success: false,
        message: 'บัญชีของคุณไม่มีสิทธิ์อัปเดตแท็บนี้ใน Google Sheets',
      });
      return;
    }

    try {
      const snap = store.getSnapshot();
      const pushRes = await pushDataToSpreadsheet(
        config,
        token,
        {
          products: snap.products,
          customers: snap.customers,
          quotations: snap.quotations,
          backorders: snap.backorders,
          users: store.getUsersForAdmin(),
        },
        allowedTargets,
        actor.role === 'Super Admin'
      );

      const partialErr =
        pushRes.failedTargets.length > 0
          ? `ซิงค์ไม่สำเร็จบางส่วน: ${pushRes.failedTargets.map((f) => `${f.target} (${f.error})`).join('; ')}`
          : null;
      const saved = store.setSheetsConfig({
        ...config,
        tabMapping: pushRes.tabMapping,
        availableTabs: pushRes.availableTabs,
        lastSyncedAt: pushRes.syncedAt,
        lastSyncDirection: 'app-to-sheets',
        lastSyncSummary: pushRes.summary,
        lastError: partialErr,
      });
      broadcast({ type: 'sheets:status', payload: saved });

      if (req.body?.notify) {
        const notif = store.addNotification({
          category: 'system',
          action: partialErr ? 'status' : 'updated',
          title: partialErr
            ? 'อัปเดตข้อมูลไป Google Sheets สำเร็จบางส่วน'
            : 'อัปเดตข้อมูลไป Google Sheets สำเร็จ',
          message: `${actor.username}: ${pushRes.summary}`,
          actor: actor.username,
        });
        emitRealtimeNotification(notif, { excludeUsername: actor.username });
      }

      res.json({
        success: pushRes.failedTargets.length === 0,
        partialSuccess: pushRes.succeededTargets.length > 0 && pushRes.failedTargets.length > 0,
        succeededTargets: pushRes.succeededTargets,
        failedTargets: pushRes.failedTargets,
        summary: pushRes.summary,
        sheetsConfig: saved,
      });
    } catch (err) {
      const errMsg = sanitizeSheetsErrorMessage(
        err instanceof Error ? err.message : 'ไม่สามารถส่งข้อมูลไป Google Sheets ได้'
      );
      const saved = store.setSheetsConfig({ ...config, lastError: errMsg });
      broadcast({ type: 'sheets:status', payload: saved });
      handleSheetsError(res, err);
    }
  });

  // Vite or static serving
  if (!options.disableVite) {
    if (!isProd) {
      const { createServer: createViteServer } = await import('vite');
      const hmrDisabled = process.env.DISABLE_HMR === 'true';
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          allowedHosts: true,
          hmr: hmrDisabled ? false : { server, path: '/vite-ws' },
          ws: { server, path: '/vite-ws' },
        },
        appType: 'spa',
      });
      if (hmrDisabled) {
        app.get('/@vite-plugin-pwa/pwa-entry-point-loaded', (_req, res) => {
          res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.send('export default function registerDevSW() {}\n');
        });
      }
      // Prevent Vite SPA fallback from returning index.html for /sw.js in dev mode
      app.get(['/sw.js', '/sw-notifications.js'], (_req, res) => {
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.sendFile(path.resolve(process.cwd(), 'public', 'sw-notifications.js'));
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(process.cwd(), 'dist');
      app.use(createStaticGzipMiddleware(distDir));
      app.use(
        '/',
        express.static(distDir, {
          setHeaders: (res, filePath) => {
            if (
              filePath.endsWith('index.html') ||
              filePath.endsWith('sw.js') ||
              filePath.endsWith('sw-notifications.js') ||
              filePath.endsWith('registerSW.js') ||
              filePath.endsWith('manifest.webmanifest')
            ) {
              res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            }
          },
        })
      );
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api')) {
          next();
          return;
        }
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  async function bootstrapServiceAccountSync() {
    if (!serviceAccountProvider.getPublicStatus().configured) return;
    const envSheetId = String(process.env.GOOGLE_SHEETS_SPREADSHEET_ID || '').trim();
    const existingConfig = store.getSheetsConfig();

    try {
      const token = await serviceAccountProvider.getAccessToken();
      if (!token) return;

      if (envSheetId && (!existingConfig || existingConfig.spreadsheetId !== envSheetId)) {
        const info = await inspectSpreadsheet(envSheetId, token);
        const preferredTabs: Partial<SheetsTabMapping> = {
          products: String(process.env.GOOGLE_SHEETS_PRODUCTS_TAB || '').trim() || undefined,
          quotations: String(process.env.GOOGLE_SHEETS_QUOTATIONS_TAB || '').trim() || undefined,
          customers: String(process.env.GOOGLE_SHEETS_CUSTOMERS_TAB || '').trim() || undefined,
          backorders: String(process.env.GOOGLE_SHEETS_BACKORDERS_TAB || '').trim() || undefined,
          users: String(process.env.GOOGLE_SHEETS_USERS_TAB || '').trim() || undefined,
        };
        const tabMapping = resolveTabMapping(info.availableTabs, preferredTabs);
        store.setSheetsConfig({
          spreadsheetId: info.spreadsheetId,
          spreadsheetTitle: info.spreadsheetTitle,
          spreadsheetUrl: info.spreadsheetUrl,
          tabMapping,
          availableTabs: info.availableTabs,
          autoSyncEnabled: true,
          lastSyncedAt: null,
          lastSyncDirection: null,
          lastSyncSummary: null,
          lastError: null,
        });
        await runServerSheetsPullCycle('System Boot', true);
      } else if (existingConfig?.autoSyncEnabled) {
        await runServerSheetsPullCycle('System Boot', false);
      }
    } catch (err) {
      const latestConfig = store.getSheetsConfig();
      if (latestConfig) {
        store.setSheetsConfig({
          ...latestConfig,
          lastError: sanitizeSheetsErrorMessage(err),
        });
      }
      console.warn('Service Account initial Google Sheets sync skipped:', sanitizeSheetsErrorMessage(err));
    }
  }

  await new Promise<void>((resolve) => {
    server.listen(listenPort, '0.0.0.0', () => {
      const addr = server.address();
      const boundPort = typeof addr === 'object' && addr ? addr.port : listenPort;
      if (!options.disableBackgroundSync) {
        console.log(`Server listening on http://0.0.0.0:${boundPort}`);
        setTimeout(() => {
          void prewarmSyncGzipCache();
        }, 25);
        if (serviceAccountProvider.getPublicStatus().configured) {
          void bootstrapServiceAccountSync();
        } else if (gasMirror.isEnabled()) {
          void gasMirror.pullNow(undefined, false);
        }
      }
      resolve();
    });
  });

  let backgroundSyncTimer: ReturnType<typeof setInterval> | null = null;
  if (!options.disableBackgroundSync) {
    if (serviceAccountProvider.getPublicStatus().configured) {
      const syncIntervalMs = Math.max(
        5000,
        Number(process.env.GOOGLE_SHEETS_POLL_INTERVAL_MS) || 12000
      );
      backgroundSyncTimer = setInterval(() => {
        void runServerSheetsPullCycle('System Auto-Sync', false);
      }, syncIntervalMs);
      if (typeof backgroundSyncTimer.unref === 'function') {
        backgroundSyncTimer.unref();
      }
    } else if (gasMirror.isEnabled()) {
      const gasPollMs = Math.max(
        8000,
        Number(process.env.GAS_MIRROR_POLL_INTERVAL_MS) || 15000
      );
      backgroundSyncTimer = setInterval(() => {
        void gasMirror.pullNow(undefined, false);
      }, gasPollMs);
      if (typeof backgroundSyncTimer.unref === 'function') {
        backgroundSyncTimer.unref();
      }
    }
  }

  return {
    app,
    server,
    wss,
    close: async () => {
      clearInterval(wsHeartbeatTimer);
      if (backgroundSyncTimer !== null) {
        clearInterval(backgroundSyncTimer);
        backgroundSyncTimer = null;
      }
      for (const c of clients) {
        try {
          c.ws.close();
        } catch {
          // ignore
        }
      }
      await store.flushPersistAsync();
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

const isEntrypoint =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
