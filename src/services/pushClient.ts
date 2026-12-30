import { isGasRuntime } from './gasBridge';
import { getSessionToken, SESSION_TOKEN_HEADER } from './sessionAuth';
import { isLikelyStaticHost } from '../shared/gasRemoteHelpers';
import type { NotificationCategory, RealtimeNotification } from '../shared/types';

export const PUSH_SERVER_URL_STORAGE_KEY = 'ssk_push_server_url';

function isDisallowedPushServerHost(host: string): boolean {
  const lower = host.toLowerCase();
  if (!lower) return true;
  if (lower === 'script.google.com' || lower.endsWith('.googleusercontent.com')) return true;
  if (
    lower === 'supabase.co' ||
    lower.endsWith('.supabase.co') ||
    lower === 'supabase.in' ||
    lower.endsWith('.supabase.in')
  ) {
    return true;
  }
  return false;
}

export function normalizePushServerUrl(rawUrl?: string | null): string | null {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (isDisallowedPushServerHost(host)) return null;
    if (parsed.protocol === 'https:') {
      return parsed.origin;
    }
    if (
      parsed.protocol === 'http:' &&
      (host === 'localhost' || host === '127.0.0.1' || host === '[::1]')
    ) {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}

export function syncPushServerUrlFromSync(rawUrl?: string | null): boolean {
  if (typeof window === 'undefined') return false;
  const normalized = normalizePushServerUrl(rawUrl);
  try {
    const rawStored = window.localStorage.getItem(PUSH_SERVER_URL_STORAGE_KEY);
    const prev = normalizePushServerUrl(rawStored);
    if (normalized) {
      if (prev === normalized) return false;
      window.localStorage.setItem(PUSH_SERVER_URL_STORAGE_KEY, normalized);
      return true;
    }
    if (rawStored && (!prev || rawUrl === '')) {
      window.localStorage.removeItem(PUSH_SERVER_URL_STORAGE_KEY);
      return true;
    }
  } catch {
    // ignore storage errors
  }
  return false;
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputBuffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(outputBuffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function uint8ArrayToUrlBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function doesVapidKeyMatch(
  existingKey: ArrayBuffer | null | undefined,
  expectedBase64Key: string
): boolean {
  if (!existingKey || !expectedBase64Key) return false;
  try {
    const existingBase64 = uint8ArrayToUrlBase64(new Uint8Array(existingKey));
    const normalizedExpected = expectedBase64Key.trim().replace(/=+$/, '');
    return existingBase64 === normalizedExpected;
  } catch {
    return false;
  }
}

export function getPushApiBaseUrl(): string {
  try {
    const metaEnv = (import.meta as unknown as { env?: Record<string, unknown> })?.env;
    const raw =
      typeof metaEnv?.VITE_PUSH_SERVER_URL === 'string'
        ? metaEnv.VITE_PUSH_SERVER_URL.trim()
        : '';
    const envNormalized = normalizePushServerUrl(raw);
    if (envNormalized) return envNormalized;
  } catch {
    // ignore env lookup errors
  }
  if (typeof window !== 'undefined') {
    try {
      const rawStored = window.localStorage.getItem(PUSH_SERVER_URL_STORAGE_KEY);
      if (rawStored) {
        const stored = normalizePushServerUrl(rawStored);
        if (stored) return stored;
        // Auto-purge invalid legacy entries (e.g. Supabase or GAS URLs) so same-origin Node push works immediately
        window.localStorage.removeItem(PUSH_SERVER_URL_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }
  return '';
}

export function getPushServerDiagnostic(): {
  apiBase: string;
  missingServerOnStaticHost: boolean;
} {
  const apiBase = getPushApiBaseUrl();
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  return {
    apiBase,
    missingServerOnStaticHost: !apiBase && isLikelyStaticHost(host),
  };
}

export function savePushServerUrlOverride(rawUrl: string): {
  ok: boolean;
  origin: string | null;
  message: string;
} {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { ok: false, origin: null, message: 'กรุณากรอก URL ของเซิร์ฟเวอร์ Node (ขึ้นต้นด้วย https://)' };
  }
  const normalized = normalizePushServerUrl(trimmed);
  if (!normalized) {
    return {
      ok: false,
      origin: null,
      message: 'URL ไม่ถูกต้อง (ต้องเป็นเซิร์ฟเวอร์ Node ที่ขึ้นต้นด้วย https:// และไม่ใช่ Supabase หรือ script.google.com)',
    };
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PUSH_SERVER_URL_STORAGE_KEY, normalized);
    } catch {
      return { ok: false, origin: null, message: 'ไม่สามารถบันทึกค่าลงในเบราว์เซอร์ได้' };
    }
  }
  return { ok: true, origin: normalized, message: `บันทึกเซิร์ฟเวอร์แจ้งเตือนแล้ว: ${normalized}` };
}

export function clearPushServerUrlOverride(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(PUSH_SERVER_URL_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function buildPushApiUrl(path: string): string {
  const base = getPushApiBaseUrl();
  return `${base}${path}`;
}

export type PushRegistrationResult =
  | 'subscribed'
  | 'permission-required'
  | 'unsupported'
  | 'unavailable';

export function isWebPushSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  // Only block inside the sandboxed Google Apps Script iframe (cross-origin, no SW/Push API).
  // Standalone PWA / Vercel / AI Studio origins support Web Push even when data is stored on GAS.
  if (isGasRuntime()) return false;
  return (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

const inFlightSubscriptions = new Map<string, Promise<PushRegistrationResult>>();
let lastPushSubscriptionError = '';

export function getLastPushSubscriptionError(): string {
  return lastPushSubscriptionError;
}

function setLastPushError(reason: string): void {
  lastPushSubscriptionError = reason.trim();
}

function formatPushErrorDetail(err: unknown): string {
  if (!err) return 'unknown error';
  if (typeof err === 'object' && err !== null) {
    const e = err as { name?: unknown; message?: unknown };
    const name = typeof e.name === 'string' && e.name ? e.name : '';
    const msg = typeof e.message === 'string' && e.message ? e.message : '';
    if (name && msg && !msg.includes(name)) return `${name}: ${msg}`.slice(0, 180);
    if (msg) return msg.slice(0, 180);
    if (name) return name;
  }
  return String(err).slice(0, 180);
}

function waitForWorkerActivated(
  worker: ServiceWorker | null | undefined,
  timeoutMs = 10000
): Promise<boolean> {
  if (!worker) return Promise.resolve(false);
  if (worker.state === 'activated') return Promise.resolve(true);
  if (worker.state === 'redundant') return Promise.resolve(false);

  return new Promise<boolean>((resolve) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      worker.removeEventListener('statechange', onStateChange);
      resolve(ok);
    };
    const onStateChange = () => {
      if (worker.state === 'activated') finish(true);
      else if (worker.state === 'redundant') finish(false);
    };
    const timer = window.setTimeout(() => finish(worker.state === 'activated'), timeoutMs);
    worker.addEventListener('statechange', onStateChange);
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function getBasePath(): string {
  const metaEnv = (import.meta as unknown as { env?: Record<string, unknown> })?.env;
  return typeof metaEnv?.BASE_URL === 'string' && metaEnv.BASE_URL ? metaEnv.BASE_URL : '/';
}

async function registerFallbackPushWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  const basePath = getBasePath();
  const reg = await navigator.serviceWorker.register(`${basePath}sw-notifications.js`, {
    scope: basePath,
    type: 'classic',
    updateViaCache: 'none',
  });
  return reg;
}

export async function registerAppServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return null;
  if (isGasRuntime() || !('serviceWorker' in navigator)) return null;
  try {
    let reg: ServiceWorkerRegistration | null | undefined =
      await navigator.serviceWorker.getRegistration();
    if (!reg) {
      const metaEnv = (import.meta as unknown as { env?: Record<string, unknown> })?.env;
      const basePath = getBasePath();
      const swUrl = metaEnv?.DEV ? `${basePath}sw-notifications.js` : `${basePath}sw.js`;
      try {
        reg = await navigator.serviceWorker.register(swUrl, {
          scope: basePath,
          type: 'classic',
          updateViaCache: 'none',
        });
      } catch {
        // Fallback directly to standalone push worker if sw.js fails to register
        reg = await registerFallbackPushWorker();
      }
    } else {
      void reg.update().catch(() => undefined);
    }
    return reg ?? null;
  } catch (err) {
    setLastPushError(`SW register: ${formatPushErrorDetail(err)}`);
    return null;
  }
}

function sendPushMetaToServiceWorker(
  registration: ServiceWorkerRegistration | null | undefined,
  username: string | null
): void {
  const target =
    registration?.active ||
    registration?.waiting ||
    registration?.installing ||
    (typeof navigator !== 'undefined' ? navigator.serviceWorker?.controller : null);
  if (!target) return;
  try {
    if (!username) {
      target.postMessage({ type: 'SSK_CLEAR_PUSH_META' });
      return;
    }
    target.postMessage({
      type: 'SSK_SET_PUSH_META',
      username: username.trim(),
      apiBase: getPushApiBaseUrl(),
    });
  } catch {
    // ignore postMessage errors
  }
}

async function getReadyServiceWorkerRegistration(
  timeoutMs = 10000,
  forceFallback = false
): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    setLastPushError('เบราว์เซอร์ไม่รองรับ Service Worker');
    return null;
  }

  let reg: ServiceWorkerRegistration | undefined | null;
  if (forceFallback) {
    try {
      reg = await registerFallbackPushWorker();
    } catch (err) {
      setLastPushError(`SW fallback: ${formatPushErrorDetail(err)}`);
    }
  } else {
    reg = await navigator.serviceWorker.getRegistration();
    if (!reg) {
      reg = await registerAppServiceWorker();
    }
  }

  if (reg?.active && reg.active.state === 'activated') {
    return reg;
  }

  const candidateWorker = reg?.installing || reg?.waiting || reg?.active;
  if (candidateWorker) {
    const activated = await waitForWorkerActivated(candidateWorker, timeoutMs);
    if (activated && reg?.active) {
      return reg;
    }
  }

  const readyReg = await Promise.race([
    navigator.serviceWorker.ready.then((r) => (r?.active ? r : null)),
    new Promise<ServiceWorkerRegistration | null>((resolve) => {
      window.setTimeout(() => resolve(reg?.active ? reg : null), Math.min(timeoutMs, 6000));
    }),
  ]);
  if (readyReg?.active) return readyReg;

  if (!forceFallback) {
    try {
      const fbReg = await registerFallbackPushWorker();
      const fbWorker = fbReg?.installing || fbReg?.waiting || fbReg?.active;
      if (fbReg?.active?.state === 'activated') return fbReg;
      if (fbWorker && (await waitForWorkerActivated(fbWorker, timeoutMs)) && fbReg?.active) {
        return fbReg;
      }
    } catch (err) {
      setLastPushError(`SW fallback: ${formatPushErrorDetail(err)}`);
    }
  }

  setLastPushError('Service Worker ยังไม่พร้อมทำงาน (active = null)');
  return null;
}

async function attemptPushSubscriptionOnce(
  cleanUser: string,
  options?: { forceRefreshSw?: boolean }
): Promise<PushRegistrationResult> {
  let keyRes: Response;
  try {
    keyRes = await fetch(buildPushApiUrl('/api/push/public-key'), {
      cache: 'no-store',
    });
  } catch (err) {
    setLastPushError(`โหลดกุญแจ VAPID ไม่สำเร็จ: ${formatPushErrorDetail(err)}`);
    return 'unavailable';
  }
  if (!keyRes.ok) {
    setLastPushError(`เซิร์ฟเวอร์แจ้งเตือนตอบกลับ HTTP ${keyRes.status} (public-key)`);
    return 'unavailable';
  }
  const keyData = (await keyRes.json().catch(() => ({}))) as {
    configured?: boolean;
    publicKey?: string;
  };
  if (!keyData.configured || !keyData.publicKey) {
    setLastPushError('เซิร์ฟเวอร์ยังไม่ได้ตั้งค่า VAPID public key');
    return 'unavailable';
  }

  const registration = await getReadyServiceWorkerRegistration(
    10000,
    Boolean(options?.forceRefreshSw)
  );
  if (!registration?.pushManager) {
    setLastPushError(
      registration
        ? 'อุปกรณ์นี้ไม่รองรับ PushManager'
        : lastPushSubscriptionError || 'ลงทะเบียน Service Worker ไม่สำเร็จ'
    );
    return registration ? 'unsupported' : 'unavailable';
  }
  if (!registration.active) {
    setLastPushError('Service Worker ยังไม่ทำงาน (กรุณาปิดแล้วเปิดแอปใหม่)');
    return 'unavailable';
  }

  let activeReg = registration;
  let subscription = await activeReg.pushManager.getSubscription();
  if (subscription) {
    const existingKey = subscription.options?.applicationServerKey;
    if (existingKey && !doesVapidKeyMatch(existingKey, keyData.publicKey)) {
      await subscription.unsubscribe().catch(() => undefined);
      subscription = null;
    }
  }

  if (!subscription) {
    try {
      subscription = await activeReg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
      });
    } catch (firstErr) {
      // Stale SW state or mismatched prior subscription: refresh SW / fallback and retry once cleanly
      try {
        const stale = await activeReg.pushManager.getSubscription().catch(() => null);
        if (stale) {
          await stale.unsubscribe().catch(() => undefined);
        }
        await activeReg.update().catch(() => undefined);
        const retryReg =
          (await getReadyServiceWorkerRegistration(8000, true)) || activeReg;
        activeReg = retryReg;
        subscription = await activeReg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
        });
      } catch (retryErr) {
        setLastPushError(
          `pushManager.subscribe ล้มเหลว: ${formatPushErrorDetail(retryErr || firstErr)}`
        );
        return 'unavailable';
      }
    }
  }

  const subJson = subscription.toJSON();
  const result = await persistPushSubscriptionJson(cleanUser, subJson);
  if (result === 'subscribed') {
    setLastPushError('');
    sendPushMetaToServiceWorker(activeReg, cleanUser);
  }
  return result;
}

export async function ensurePushSubscription(
  username: string,
  options?: { forceRefreshSw?: boolean }
): Promise<PushRegistrationResult> {
  const cleanUser = String(username || '').trim();
  if (!cleanUser || !isWebPushSupported()) return 'unsupported';
  if (window.Notification.permission !== 'granted') return 'permission-required';

  const existingPromise = inFlightSubscriptions.get(cleanUser.toLowerCase());
  if (existingPromise) {
    return existingPromise;
  }

  const run = (async (): Promise<PushRegistrationResult> => {
    const retryDelays = options?.forceRefreshSw ? [0] : [0, 450, 1200];
    for (let i = 0; i < retryDelays.length; i += 1) {
      if (retryDelays[i] > 0) {
        await sleep(retryDelays[i]);
      }
      try {
        const result = await attemptPushSubscriptionOnce(cleanUser, options);
        if (result === 'subscribed' || result === 'unsupported' || result === 'permission-required') {
          return result;
        }
      } catch (err) {
        setLastPushError(`ข้อผิดพลาดระหว่างลงทะเบียน: ${formatPushErrorDetail(err)}`);
      }
    }
    return 'unavailable';
  })();

  inFlightSubscriptions.set(cleanUser.toLowerCase(), run);
  try {
    return await run;
  } finally {
    inFlightSubscriptions.delete(cleanUser.toLowerCase());
  }
}

export async function persistPushSubscriptionJson(
  username: string,
  subJson: PushSubscriptionJSON
): Promise<PushRegistrationResult> {
  const cleanUser = String(username || '').trim();
  const sessionToken = getSessionToken();
  const apiBase = getPushApiBaseUrl();
  if (!cleanUser || !subJson?.endpoint) {
    setLastPushError('ไม่พบข้อมูลผู้ใช้หรือ push endpoint');
    return 'unavailable';
  }
  if (!sessionToken && apiBase) {
    setLastPushError('ไม่พบ session token สำหรับส่งไปเซิร์ฟเวอร์แจ้งเตือน');
    return 'unavailable';
  }
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (sessionToken) {
      headers[SESSION_TOKEN_HEADER] = sessionToken;
    }
    const saveRes = await fetch(buildPushApiUrl('/api/push/subscribe'), {
      method: 'POST',
      headers,
      ...(!apiBase ? { credentials: 'same-origin' as RequestCredentials } : {}),
      body: JSON.stringify({ subscription: subJson }),
    });
    if (!saveRes.ok) {
      const errData = (await saveRes.json().catch(() => ({}))) as { message?: string };
      setLastPushError(
        errData.message || `บันทึกอุปกรณ์ไม่สำเร็จ (HTTP ${saveRes.status})`
      );
      return 'unavailable';
    }
    setLastPushError('');
    return 'subscribed';
  } catch (err) {
    setLastPushError(`ส่งข้อมูลสมัครแจ้งเตือนไม่สำเร็จ: ${formatPushErrorDetail(err)}`);
    return 'unavailable';
  }
}

export async function removePushSubscription(username: string): Promise<void> {
  const cleanUser = String(username || '').trim();
  const sessionToken = getSessionToken();
  if (!cleanUser || !isWebPushSupported()) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    sendPushMetaToServiceWorker(registration, null);
    const subscription = await registration?.pushManager?.getSubscription();
    if (!subscription || !sessionToken) return;
    await fetch(buildPushApiUrl('/api/push/unsubscribe'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        [SESSION_TOKEN_HEADER]: sessionToken,
      },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    }).catch(() => undefined);
  } catch {
    // ignore cleanup failures on logout
  }
}

export async function dispatchPushNotification(params: {
  username: string;
  actorDisplayName?: string;
  notification: {
    id?: string;
    category: NotificationCategory;
    action: RealtimeNotification['action'];
    title: string;
    message: string;
    targetId?: string;
    targetOwnerUsername?: string;
    targetCreatedBy?: string;
    createdAt?: string;
  };
}): Promise<boolean> {
  if (typeof window === 'undefined' || isGasRuntime()) return false;
  const cleanUser = String(params.username || '').trim();
  const sessionToken = getSessionToken();
  if (!cleanUser || !sessionToken) return false;
  try {
    const res = await fetch(buildPushApiUrl('/api/push/dispatch'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        [SESSION_TOKEN_HEADER]: sessionToken,
      },
      body: JSON.stringify({
        notification: {
          id:
            params.notification.id ||
            `push-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          category: params.notification.category,
          action: params.notification.action,
          title: params.notification.title,
          message: params.notification.message,
          actor: params.actorDisplayName || cleanUser,
          ...(params.notification.targetId ? { targetId: params.notification.targetId } : {}),
          ...(params.notification.targetOwnerUsername
            ? { targetOwnerUsername: params.notification.targetOwnerUsername }
            : {}),
          ...(params.notification.targetCreatedBy
            ? { targetCreatedBy: params.notification.targetCreatedBy }
            : {}),
          createdAt: params.notification.createdAt || new Date().toISOString(),
        },
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function syncPushBadgeState(
  username: string,
  payload: {
    unreadCount?: number;
    markAllRead?: boolean;
    readNotificationId?: string;
    cleared?: boolean;
  }
): Promise<void> {
  if (typeof window === 'undefined' || isGasRuntime()) return;
  const cleanUser = String(username || '').trim();
  const sessionToken = getSessionToken();
  if (!cleanUser || !sessionToken) return;
  try {
    await fetch(buildPushApiUrl('/api/push/badge-sync'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        [SESSION_TOKEN_HEADER]: sessionToken,
      },
      body: JSON.stringify(payload),
    });
  } catch {
    // non-blocking best-effort sync
  }
}

export interface PushTestResult {
  ok: boolean;
  scheduled?: boolean;
  delaySeconds?: number;
  deviceCount?: number;
  sent?: number;
  failed?: number;
  removedExpired?: number;
  statusCodes?: number[];
  message: string;
}

export async function getCurrentPushEndpoint(): Promise<string | null> {
  if (!isWebPushSupported()) return null;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager?.getSubscription();
    return subscription?.endpoint || null;
  } catch {
    return null;
  }
}

export async function sendTestPushNotification(
  username: string,
  options?: { delaySeconds?: number }
): Promise<PushTestResult> {
  const cleanUser = String(username || '').trim();
  const sessionToken = getSessionToken();
  if (!cleanUser || !sessionToken) {
    return { ok: false, message: 'กรุณาเข้าสู่ระบบก่อนทดสอบการแจ้งเตือน' };
  }
  try {
    const endpoint = await getCurrentPushEndpoint();
    const delaySeconds =
      typeof options?.delaySeconds === 'number' && Number.isFinite(options.delaySeconds)
        ? Math.max(0, Math.min(15, Math.floor(options.delaySeconds)))
        : 0;
    const res = await fetch(buildPushApiUrl('/api/push/test'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        [SESSION_TOKEN_HEADER]: sessionToken,
      },
      body: JSON.stringify({
        delaySeconds,
        ...(endpoint ? { endpoint } : {}),
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      scheduled?: boolean;
      delaySeconds?: number;
      deviceCount?: number;
      sent?: number;
      failed?: number;
      removedExpired?: number;
      statusCodes?: number[];
      message?: string;
    };
    return {
      ok: Boolean(res.ok && data.success),
      scheduled: data.scheduled,
      delaySeconds: data.delaySeconds,
      deviceCount: data.deviceCount,
      sent: data.sent,
      failed: data.failed,
      removedExpired: data.removedExpired,
      statusCodes: data.statusCodes,
      message:
        data.message ||
        (res.ok ? 'ส่งแจ้งเตือนทดสอบแล้ว' : `ทดสอบไม่สำเร็จ (HTTP ${res.status})`),
    };
  } catch {
    return { ok: false, message: 'เชื่อมต่อเซิร์ฟเวอร์แจ้งเตือนไม่สำเร็จ' };
  }
}

