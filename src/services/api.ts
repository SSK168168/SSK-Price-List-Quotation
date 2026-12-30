import {
  isExpressApiActive,
  markExpressBackendUnavailable,
  shouldUseGasTransport,
  waitForExpressBackendProbe,
} from './backendRouter';
import {
  extractGasBridgeResult,
  getRemoteGasUrl,
  invokeGasDispatch,
  invokeRemoteGasDispatch,
  isGasRuntime,
  parseGasRequestBody,
} from './gasBridge';
import {
  deleteFallbackBackorder,
  isEndpointNotFoundError,
  upsertFallbackBackorder,
} from './backorderLocalFallback';
import {
  applyRenewedSessionToken,
  getSessionGeneration,
  getSessionToken,
  RENEWED_SESSION_TOKEN_HEADER,
  SESSION_TOKEN_HEADER,
} from './sessionAuth';
import type {
  ActiveUserPresence,
  AssignableUserOption,
  AuditLogEntry,
  BackorderRecord,
  BulkAssignCustomerOwnerResult,
  CategoryRuleItem,
  Customer,
  Product,
  QuotationRecord,
  RealtimeNotification,
  ServiceAccountPublicStatus,
  SheetsSyncConfig,
  SheetsTabMapping,
  SyncEntityHashes,
  UserAccount,
} from '../shared/types';


let fallbackClientSessionId = '';

export function getClientSessionId(): string {
  if (typeof window === 'undefined') return 'server';
  try {
    const existing = window.sessionStorage.getItem('sskClientId');
    if (existing) return existing;
    const created =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `ssk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem('sskClientId', created);
    return created;
  } catch {
    if (!fallbackClientSessionId) {
      fallbackClientSessionId = `ssk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
    return fallbackClientSessionId;
  }
}

export class ApiRequestError extends Error {
  status: number;
  needsGoogleAuth?: boolean;
  conflict?: boolean;
  nextQuoteNumber?: string;

  constructor(
    message: string,
    status: number,
    needsGoogleAuth?: boolean,
    conflict?: boolean,
    nextQuoteNumber?: string
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.needsGoogleAuth = needsGoogleAuth;
    this.conflict = conflict;
    this.nextQuoteNumber = nextQuoteNumber;
  }
}

async function apiFetch<T>(
  url: string,
  options: RequestInit = {},
  username?: string,
  googleAccessToken?: string | null
): Promise<T> {
  const sessionToken = getSessionToken();
  const sessionGeneration = getSessionGeneration();
  const maybeApplyGasRenewedToken = (payload: unknown) => {
    if (payload && typeof payload === 'object' && 'renewedSessionToken' in payload) {
      applyRenewedSessionToken((payload as Record<string, unknown>).renewedSessionToken, {
        requestToken: sessionToken,
        requestGeneration: sessionGeneration,
        expectedUsername: username,
      });
    }
  };
  if (isGasRuntime()) {
    const raw = await invokeGasDispatch({
      method: (options.method || 'GET').toUpperCase(),
      path: url,
      body: parseGasRequestBody(options.body),
      username: username || '',
      sessionToken: sessionToken || undefined,
      clientId: getClientSessionId(),
    });
    const parsed = extractGasBridgeResult<T>(raw);
    if (!parsed.ok) {
      throw new ApiRequestError(
        parsed.error.message,
        parsed.error.status,
        parsed.error.needsGoogleAuth,
        parsed.error.conflict,
        parsed.error.nextQuoteNumber
      );
    }
    maybeApplyGasRenewedToken(parsed.data);
    return parsed.data;
  }

  if (!isExpressApiActive()) {
    await waitForExpressBackendProbe();
  }

  const remoteGasUrl = getRemoteGasUrl();
  if (!isExpressApiActive() && remoteGasUrl) {
    try {
      const raw = await invokeRemoteGasDispatch(remoteGasUrl, {
        method: (options.method || 'GET').toUpperCase(),
        path: url,
        body: parseGasRequestBody(options.body),
        username: username || '',
        sessionToken: sessionToken || undefined,
        clientId: getClientSessionId(),
      });
      const parsed = extractGasBridgeResult<T>(raw);
      if (!parsed.ok) {
        throw new ApiRequestError(
          parsed.error.message,
          parsed.error.status,
          parsed.error.needsGoogleAuth,
          parsed.error.conflict,
          parsed.error.nextQuoteNumber
        );
      }
      maybeApplyGasRenewedToken(parsed.data);
      return parsed.data;
    } catch (err) {
      if (err instanceof ApiRequestError) throw err;
      const msg = err instanceof Error ? err.message : String(err);
      throw new ApiRequestError(
        `ไม่สามารถเชื่อมต่อ Google Apps Script ได้ (${msg}): กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตและสิทธิ์การเข้าถึง`,
        503
      );
    }
  }

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-client-id': getClientSessionId(),
      ...((options.headers as Record<string, string>) || {}),
    };
    if (sessionToken) {
      headers[SESSION_TOKEN_HEADER] = sessionToken;
    }
    if (googleAccessToken) {
      headers.Authorization = `Bearer ${googleAccessToken}`;
    }

    const res = await fetch(url, { ...options, headers });
    const rawText = await res.text();
    let data: Record<string, unknown> | null = null;
    try {
      data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : null;
    } catch {
      if (remoteGasUrl) {
        markExpressBackendUnavailable();
        const raw = await invokeRemoteGasDispatch(remoteGasUrl, {
          method: (options.method || 'GET').toUpperCase(),
          path: url,
          body: parseGasRequestBody(options.body),
          username: username || '',
          sessionToken: sessionToken || undefined,
          clientId: getClientSessionId(),
        });
        const parsed = extractGasBridgeResult<T>(raw);
        if (!parsed.ok) {
          throw new ApiRequestError(
            parsed.error.message,
            parsed.error.status,
            parsed.error.needsGoogleAuth,
            parsed.error.conflict,
            parsed.error.nextQuoteNumber
          );
        }
        maybeApplyGasRenewedToken(parsed.data);
        return parsed.data;
      }
      throw new ApiRequestError(
        'ไม่พบเซิร์ฟเวอร์ API บนโฮสต์นี้',
        res.status || 404
      );
    }
    if (!res.ok) {
      throw new ApiRequestError(
        (typeof data?.message === 'string' ? data.message : '') ||
          'เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์',
        res.status,
        Boolean(data?.needsGoogleAuth),
        Boolean(data?.conflict),
        typeof data?.nextQuoteNumber === 'string' ? data.nextQuoteNumber : undefined
      );
    }
    const renewedHeaderToken = res.headers?.get?.(RENEWED_SESSION_TOKEN_HEADER);
    if (renewedHeaderToken) {
      applyRenewedSessionToken(renewedHeaderToken, {
        requestToken: sessionToken,
        requestGeneration: sessionGeneration,
        expectedUsername: username,
      });
    }
    return data as T;
  } catch (err) {
    if (err instanceof ApiRequestError) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    throw new ApiRequestError(
      `เกิดข้อผิดพลาดในการเชื่อมต่อเครือข่าย (${msg}): กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตหรือลิงก์ API`,
      503
    );
  }
}

export async function loginRequest(username: string, password: string) {
  return apiFetch<{
    success: boolean;
    user?: UserAccount;
    sessionToken?: string;
    sessionExpiresAt?: string;
    onlineUsers?: ActiveUserPresence[];
    message?: string;
  }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      username,
      password,
      clientId: getClientSessionId(),
    }),
  });
}

export async function logoutRequest(username: string) {
  return apiFetch<{
    success: boolean;
    onlineUsers?: ActiveUserPresence[];
  }>(
    '/api/auth/logout',
    {
      method: 'POST',
      body: JSON.stringify({
        username,
        clientId: getClientSessionId(),
      }),
    },
    username
  );
}

export interface SyncSnapshotResponse {
  success: boolean;
  products?: Product[];
  productsUnchanged?: boolean;
  customers?: Customer[];
  customersUnchanged?: boolean;
  quotations?: QuotationRecord[];
  quotationsUnchanged?: boolean;
  backorders?: BackorderRecord[];
  backordersUnchanged?: boolean;
  categoryRules?: CategoryRuleItem[];
  categoryRulesUnchanged?: boolean;
  users?: UserAccount[];
  usersUnchanged?: boolean;
  assignableUsers?: AssignableUserOption[];
  notifications?: RealtimeNotification[];
  notificationsUnchanged?: boolean;
  auditLogs?: AuditLogEntry[];
  auditLogsUnchanged?: boolean;
  hashes?: SyncEntityHashes;
  nextQuoteNumber?: string;
  sheetsConfig: SheetsSyncConfig | null;
  serviceAccount?: ServiceAccountPublicStatus;
  pushServerUrl?: string;
  currentUser?: UserAccount | null;
  onlineUsers?: ActiveUserPresence[];
}

export async function fetchAuditLogsRequest(username: string) {
  return apiFetch<{ success: boolean; auditLogs: AuditLogEntry[] }>(
    '/api/audit-logs',
    {},
    username
  );
}

export async function deleteAuditLogsRequest(username: string) {
  return apiFetch<{ success: boolean; auditLogs: AuditLogEntry[] }>(
    '/api/audit-logs',
    { method: 'DELETE' },
    username
  );
}

export async function deleteSingleAuditLogRequest(username: string, id: string) {
  return apiFetch<{ success: boolean; auditLogs: AuditLogEntry[] }>(
    `/api/audit-logs/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    username
  );
}

export async function fetchSyncSnapshot(
  username: string,
  fresh = false,
  knownHashes?: SyncEntityHashes,
  waitSheets = false
) {
  const params = new URLSearchParams();
  if (fresh) params.set('fresh', '1');
  if (waitSheets) params.set('waitSheets', '1');
  const qs = params.toString();
  const path = qs ? `/api/sync?${qs}` : '/api/sync';
  const body =
    shouldUseGasTransport() && knownHashes
      ? JSON.stringify({ fresh, knownHashes })
      : undefined;
  return apiFetch<SyncSnapshotResponse>(
    path,
    body ? { method: 'GET', body } : {},
    username
  );
}

export async function createProductRequest(
  product: Partial<Product>,
  username: string
) {
  return apiFetch<{
    success: boolean;
    product: Product;
    notifications?: RealtimeNotification[];
    sheetsConfig?: SheetsSyncConfig | null;
    onlineUsers?: ActiveUserPresence[];
    hashes?: SyncEntityHashes;
  }>(
    '/api/products',
    { method: 'POST', body: JSON.stringify(product) },
    username
  );
}

export async function updateProductRequest(
  id: string,
  product: Partial<Product>,
  username: string
) {
  return apiFetch<{
    success: boolean;
    product: Product;
    notifications?: RealtimeNotification[];
    auditLogs?: AuditLogEntry[];
    sheetsConfig?: SheetsSyncConfig | null;
    onlineUsers?: ActiveUserPresence[];
    hashes?: SyncEntityHashes;
  }>(
    `/api/products/${encodeURIComponent(id)}`,
    { method: 'PUT', body: JSON.stringify(product) },
    username
  );
}

export async function deleteProductRequest(id: string, username: string) {
  return apiFetch<{
    success: boolean;
    notifications?: RealtimeNotification[];
    sheetsConfig?: SheetsSyncConfig | null;
    onlineUsers?: ActiveUserPresence[];
    hashes?: SyncEntityHashes;
  }>(
    `/api/products/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    username
  );
}

export async function importProductsCsvRequest(
  params: { csvText?: string; useBundled?: boolean },
  username: string
) {
  return apiFetch<{
    success: boolean;
    count: number;
    products: Product[];
    notifications?: RealtimeNotification[];
    sheetsConfig?: SheetsSyncConfig | null;
    onlineUsers?: ActiveUserPresence[];
    hashes?: SyncEntityHashes;
  }>(
    '/api/products/import-csv',
    { method: 'POST', body: JSON.stringify(params) },
    username
  );
}

export async function upsertCustomerRequest(
  customer: Partial<Customer>,
  username: string,
  options?: { syncQuotationsMode?: 'none' | 'fill_and_changed' | 'overwrite' }
) {
  return apiFetch<{
    success: boolean;
    customer: Customer;
    customers?: Customer[];
    ownerChanged?: boolean;
    updatedQuotationsCount?: number;
    updatedBackordersCount?: number;
    syncedQuotationsCount?: number;
    quotations?: QuotationRecord[];
    backorders?: BackorderRecord[];
    notifications?: RealtimeNotification[];
    auditLogs?: AuditLogEntry[];
    sheetsConfig?: SheetsSyncConfig | null;
    onlineUsers?: ActiveUserPresence[];
    hashes?: SyncEntityHashes;
  }>(
    '/api/customers',
    {
      method: 'POST',
      body: JSON.stringify({
        ...customer,
        ...(options?.syncQuotationsMode ? { syncQuotationsMode: options.syncQuotationsMode } : {}),
        compactResponse: shouldUseGasTransport(),
      }),
    },
    username
  );
}

export async function bulkAssignCustomerOwnersRequest(
  customerIds: string[],
  ownerUsername: string,
  username: string
) {
  return apiFetch<
    BulkAssignCustomerOwnerResult & {
      notifications?: RealtimeNotification[];
      sheetsConfig?: SheetsSyncConfig | null;
      onlineUsers?: ActiveUserPresence[];
      hashes?: SyncEntityHashes;
    }
  >(
    '/api/customers/bulk-assign-owner',
    {
      method: 'POST',
      body: JSON.stringify({ customerIds, ownerUsername }),
    },
    username
  );
}

export async function deleteCustomerRequest(id: string, username: string) {
  return apiFetch<{
    success: boolean;
    customers?: Customer[];
    notifications?: RealtimeNotification[];
    sheetsConfig?: SheetsSyncConfig | null;
    onlineUsers?: ActiveUserPresence[];
    hashes?: SyncEntityHashes;
  }>(
    `/api/customers/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    username
  );
}

export async function fetchNextQuoteNumber(username: string) {
  return apiFetch<{ success: boolean; quoteNumber: string }>(
    '/api/quotations/next-number',
    {},
    username
  );
}

export async function saveQuotationRequest(
  record: Partial<QuotationRecord>,
  username: string,
  expectNew = false
) {
  return apiFetch<{
    success: boolean;
    quotation: QuotationRecord;
    quotations?: QuotationRecord[];
    nextQuoteNumber?: string;
    customers?: Customer[];
    notifications?: RealtimeNotification[];
    auditLogs?: AuditLogEntry[];
    sheetsConfig?: SheetsSyncConfig | null;
    onlineUsers?: ActiveUserPresence[];
    hashes?: SyncEntityHashes;
  }>(
    '/api/quotations',
    {
      method: 'POST',
      body: JSON.stringify({
        ...record,
        expectNew,
        compactResponse: shouldUseGasTransport(),
      }),
    },
    username
  );
}

export async function deleteQuotationRequest(
  quoteNumber: string,
  username: string
) {
  return apiFetch<{
    success: boolean;
    quotations?: QuotationRecord[];
    notifications?: RealtimeNotification[];
    auditLogs?: AuditLogEntry[];
    sheetsConfig?: SheetsSyncConfig | null;
    onlineUsers?: ActiveUserPresence[];
    hashes?: SyncEntityHashes;
  }>(
    `/api/quotations/${encodeURIComponent(quoteNumber)}`,
    { method: 'DELETE' },
    username
  );
}

async function fetchSameOriginBackorder<T>(
  url: string,
  options: RequestInit,
  username: string
): Promise<T | null> {
  if (typeof window === 'undefined' || isGasRuntime()) return null;
  const sessionToken = getSessionToken();
  const sessionGeneration = getSessionGeneration();
  if (!sessionToken) return null;
  try {
    const res = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        'x-client-id': getClientSessionId(),
        [SESSION_TOKEN_HEADER]: sessionToken,
        ...((options.headers as Record<string, string>) || {}),
      },
    });
    const rawText = await res.text();
    const parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : null;
    if (!res.ok || !parsed || parsed.success === false) {
      return null;
    }
    const renewedHeaderToken = res.headers?.get?.(RENEWED_SESSION_TOKEN_HEADER);
    if (renewedHeaderToken) {
      applyRenewedSessionToken(renewedHeaderToken, {
        requestToken: sessionToken,
        requestGeneration: sessionGeneration,
        expectedUsername: username,
      });
    }
    return parsed as T;
  } catch {
    return null;
  }
}

export async function saveBackorderRequest(
  record: Partial<BackorderRecord>,
  username: string
) {
  try {
    return await apiFetch<{
      success: boolean;
      backorder: BackorderRecord;
      backorders?: BackorderRecord[];
      notifications?: RealtimeNotification[];
      sheetsConfig?: SheetsSyncConfig | null;
      onlineUsers?: ActiveUserPresence[];
      hashes?: SyncEntityHashes;
      usedFallback?: boolean;
    }>(
      '/api/backorders',
      {
        method: 'POST',
        body: JSON.stringify({
          ...record,
          compactResponse: shouldUseGasTransport(),
        }),
      },
      username
    );
  } catch (err) {
    if (
      err instanceof ApiRequestError &&
      isEndpointNotFoundError(err.message, err.status)
    ) {
      const sameOrigin = await fetchSameOriginBackorder<{
        success: boolean;
        backorder: BackorderRecord;
        backorders?: BackorderRecord[];
        notifications?: RealtimeNotification[];
        sheetsConfig?: SheetsSyncConfig | null;
        onlineUsers?: ActiveUserPresence[];
        hashes?: SyncEntityHashes;
      }>(
        '/api/backorders',
        { method: 'POST', body: JSON.stringify(record) },
        username
      );
      if (sameOrigin) {
        return { ...sameOrigin, usedFallback: true };
      }
      const localRes = upsertFallbackBackorder(record, username);
      return {
        success: true,
        backorder: localRes.backorder,
        backorders: localRes.backorders,
        usedFallback: true,
      };
    }
    throw err;
  }
}

export async function deleteBackorderRequest(id: string, username: string) {
  try {
    return await apiFetch<{
      success: boolean;
      backorders?: BackorderRecord[];
      notifications?: RealtimeNotification[];
      auditLogs?: AuditLogEntry[];
      sheetsConfig?: SheetsSyncConfig | null;
      onlineUsers?: ActiveUserPresence[];
      hashes?: SyncEntityHashes;
      usedFallback?: boolean;
    }>(
      `/api/backorders/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      username
    );
  } catch (err) {
    if (
      err instanceof ApiRequestError &&
      isEndpointNotFoundError(err.message, err.status)
    ) {
      const sameOrigin = await fetchSameOriginBackorder<{
        success: boolean;
        backorders?: BackorderRecord[];
      }>(
        `/api/backorders/${encodeURIComponent(id)}`,
        { method: 'DELETE' },
        username
      );
      const localList = deleteFallbackBackorder(id, username);
      if (sameOrigin) {
        return {
          ...sameOrigin,
          backorders: sameOrigin.backorders ?? localList,
          usedFallback: true,
        };
      }
      return {
        success: true,
        backorders: localList,
        usedFallback: true,
      };
    }
    throw err;
  }
}

export async function fetchUsersRequest(username: string) {
  return apiFetch<{ success: boolean; users: UserAccount[] }>(
    '/api/users',
    {},
    username
  );
}

export async function saveUserRequest(
  user: Partial<UserAccount>,
  username: string
) {
  return apiFetch<{
    success: boolean;
    user: UserAccount;
    users: UserAccount[];
    notifications?: RealtimeNotification[];
    sheetsConfig?: SheetsSyncConfig | null;
    onlineUsers?: ActiveUserPresence[];
    hashes?: SyncEntityHashes;
  }>(
    '/api/users',
    { method: 'POST', body: JSON.stringify(user) },
    username
  );
}

export async function deleteUserRequest(id: string, username: string) {
  return apiFetch<{
    success: boolean;
    users: UserAccount[];
    notifications?: RealtimeNotification[];
    sheetsConfig?: SheetsSyncConfig | null;
    onlineUsers?: ActiveUserPresence[];
    hashes?: SyncEntityHashes;
  }>(
    `/api/users/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    username
  );
}

export async function markAllNotificationsReadRequest(username: string) {
  return apiFetch<{ success: boolean; notifications: RealtimeNotification[] }>(
    '/api/notifications/read-all',
    { method: 'POST' },
    username
  );
}

export async function markNotificationReadRequest(
  notificationId: string,
  username: string
) {
  return apiFetch<{ success: boolean; notifications: RealtimeNotification[] }>(
    `/api/notifications/${encodeURIComponent(notificationId)}/read`,
    { method: 'POST' },
    username
  );
}

export async function deleteNotificationRequest(
  notificationId: string,
  username: string
) {
  return apiFetch<{ success: boolean; notifications: RealtimeNotification[] }>(
    `/api/notifications/${encodeURIComponent(notificationId)}`,
    { method: 'DELETE' },
    username
  );
}

export async function clearNotificationsRequest(username: string) {
  return apiFetch<{ success: boolean; notifications: RealtimeNotification[] }>(
    '/api/notifications',
    { method: 'DELETE' },
    username
  );
}

// Google Sheets Sync API
export async function inspectGoogleSheetRequest(
  spreadsheetInput: string,
  username: string,
  googleAccessToken?: string | null
) {
  return apiFetch<{
    success: boolean;
    spreadsheetId: string;
    spreadsheetTitle: string;
    spreadsheetUrl: string;
    availableTabs: string[];
    suggestedMapping: SheetsTabMapping;
  }>(
    '/api/sheets/inspect',
    { method: 'POST', body: JSON.stringify({ spreadsheetInput }) },
    username,
    googleAccessToken
  );
}

export async function createGoogleSheetRequest(
  title: string,
  username: string,
  googleAccessToken?: string | null
) {
  return apiFetch<{ success: boolean; sheetsConfig: SheetsSyncConfig }>(
    '/api/sheets/create',
    { method: 'POST', body: JSON.stringify({ title }) },
    username,
    googleAccessToken
  );
}

export async function connectGoogleSheetRequest(
  params: {
    spreadsheetInput: string;
    tabMapping: SheetsTabMapping;
    autoSyncEnabled: boolean;
    initialDirection: 'pull' | 'push';
  },
  username: string,
  googleAccessToken?: string | null
) {
  return apiFetch<{ success: boolean; sheetsConfig: SheetsSyncConfig }>(
    '/api/sheets/connect',
    { method: 'POST', body: JSON.stringify(params) },
    username,
    googleAccessToken
  );
}

export async function updateSheetsSettingsRequest(
  params: { autoSyncEnabled?: boolean; tabMapping?: Partial<SheetsTabMapping> },
  username: string
) {
  return apiFetch<{ success: boolean; sheetsConfig: SheetsSyncConfig }>(
    '/api/sheets/settings',
    { method: 'POST', body: JSON.stringify(params) },
    username
  );
}

export async function disconnectGoogleSheetRequest(username: string) {
  return apiFetch<{ success: boolean }>(
    '/api/sheets/disconnect',
    { method: 'DELETE' },
    username
  );
}

export async function pullFromGoogleSheetsRequest(
  username: string,
  googleAccessToken?: string | null,
  force = false
) {
  return apiFetch<{
    success: boolean;
    changed: boolean;
    summary: string;
    sheetsConfig: SheetsSyncConfig;
  }>(
    '/api/sheets/pull',
    { method: 'POST', body: JSON.stringify({ force }) },
    username,
    googleAccessToken
  );
}

export async function pushToGoogleSheetsRequest(
  targets: Array<'products' | 'customers' | 'quotations' | 'backorders' | 'users'>,
  username: string,
  googleAccessToken?: string | null,
  notify = false
) {
  return apiFetch<{
    success: boolean;
    summary: string;
    sheetsConfig: SheetsSyncConfig;
  }>(
    '/api/sheets/push',
    { method: 'POST', body: JSON.stringify({ targets, notify }) },
    username,
    googleAccessToken
  );
}

export async function createServerExportDownloadUrl(
  dataUrl: string,
  filename: string,
  explicitUsername?: string
): Promise<string | null> {
  if (typeof window === 'undefined' || isGasRuntime()) return null;
  if (!isExpressApiActive()) {
    await waitForExpressBackendProbe().catch(() => {});
    if (!isExpressApiActive()) return null;
  }

  const sessionToken = getSessionToken();
  const sessionGeneration = getSessionGeneration();
  if (!sessionToken) return null;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), 3500) : null;
  try {
    const res = await fetch('/api/export-file', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-client-id': getClientSessionId(),
        [SESSION_TOKEN_HEADER]: sessionToken,
      },
      body: JSON.stringify({ dataUrl, filename }),
      signal: controller?.signal,
    });
    if (!res.ok) return null;
    const renewedHeaderToken = res.headers?.get?.(RENEWED_SESSION_TOKEN_HEADER);
    if (renewedHeaderToken) {
      applyRenewedSessionToken(renewedHeaderToken, {
        requestToken: sessionToken,
        requestGeneration: sessionGeneration,
        expectedUsername: explicitUsername,
      });
    }
    const data = (await res.json()) as { success?: boolean; downloadUrl?: string };
    return data?.success && typeof data.downloadUrl === 'string' ? data.downloadUrl : null;
  } catch {
    return null;
  } finally {
    if (timer !== null) {
      window.clearTimeout(timer);
    }
  }
}

export async function fetchSyncQueueStatus(): Promise<{
  success: boolean;
  deadLetterCount: number;
  pendingMutationCount: number;
  lastPullError: string | null;
} | null> {
  if (isGasRuntime() || !isExpressApiActive()) return null;
  try {
    return await apiFetch<{
      success: boolean;
      deadLetterCount: number;
      pendingMutationCount: number;
      lastPullError: string | null;
    }>('/api/sync/status');
  } catch {
    return null;
  }
}

export async function retrySyncDeadLetters(): Promise<{
  success: boolean;
  retriedCount: number;
  deadLetterCount: number;
} | null> {
  if (isGasRuntime() || !isExpressApiActive()) return null;
  try {
    return await apiFetch<{
      success: boolean;
      retriedCount: number;
      deadLetterCount: number;
    }>('/api/sync/retry-dead-letters', { method: 'POST', body: '{}' });
  } catch {
    return null;
  }
}

