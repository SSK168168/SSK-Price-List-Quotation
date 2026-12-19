import { isGasRuntime } from './gasBridge';
import type { NotificationCategory, RealtimeNotification } from '../shared/types';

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
    const raw = typeof metaEnv?.VITE_PUSH_SERVER_URL === 'string'
      ? metaEnv.VITE_PUSH_SERVER_URL.trim()
      : '';
    return raw ? raw.replace(/\/+$/, '') : '';
  } catch {
    return '';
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

async function getReadyServiceWorkerRegistration(
  timeoutMs = 8000
): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  let reg = await navigator.serviceWorker.getRegistration();
  if (!reg) {
    try {
      const base = (import.meta as unknown as { env?: Record<string, unknown> })?.env?.BASE_URL;
      const basePath = typeof base === 'string' && base ? base : '/';
      const swUrl =
        (import.meta as unknown as { env?: Record<string, unknown> })?.env?.DEV
          ? `${basePath}dev-sw.js?dev-sw`
          : `${basePath}sw.js`;
      reg = await navigator.serviceWorker.register(swUrl, {
        scope: basePath,
        type: 'classic',
      });
    } catch {
      // fall through to serviceWorker.ready wait below
    }
  }

  if (reg?.active) {
    return reg;
  }

  return Promise.race([
    navigator.serviceWorker.ready.then((r) => r || null),
    new Promise<ServiceWorkerRegistration | null>((resolve) => {
      window.setTimeout(() => resolve(reg || null), timeoutMs);
    }),
  ]);
}

export async function ensurePushSubscription(
  username: string
): Promise<PushRegistrationResult> {
  const cleanUser = String(username || '').trim();
  if (!cleanUser || !isWebPushSupported()) return 'unsupported';
  if (window.Notification.permission !== 'granted') return 'permission-required';

  try {
    const keyRes = await fetch(buildPushApiUrl('/api/push/public-key'), {
      cache: 'no-store',
    });
    if (!keyRes.ok) return 'unavailable';
    const keyData = (await keyRes.json()) as { configured?: boolean; publicKey?: string };
    if (!keyData.configured || !keyData.publicKey) return 'unavailable';

    const registration = await getReadyServiceWorkerRegistration();
    if (!registration?.pushManager) return 'unsupported';

    let subscription = await registration.pushManager.getSubscription();
    if (subscription) {
      const existingKey = subscription.options?.applicationServerKey;
      if (existingKey && !doesVapidKeyMatch(existingKey, keyData.publicKey)) {
        // Server VAPID keys changed; replace stale subscription cleanly
        await subscription.unsubscribe().catch(() => undefined);
        subscription = null;
      }
    }

    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
      });
    }

    const subJson = subscription.toJSON();
    return await persistPushSubscriptionJson(cleanUser, subJson);
  } catch {
    return 'unavailable';
  }
}

export async function persistPushSubscriptionJson(
  username: string,
  subJson: PushSubscriptionJSON
): Promise<PushRegistrationResult> {
  const cleanUser = String(username || '').trim();
  if (!cleanUser || !subJson?.endpoint) return 'unavailable';
  try {
    const saveRes = await fetch(buildPushApiUrl('/api/push/subscribe'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-username': cleanUser,
      },
      body: JSON.stringify({ subscription: subJson }),
    });
    return saveRes.ok ? 'subscribed' : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

export async function removePushSubscription(username: string): Promise<void> {
  const cleanUser = String(username || '').trim();
  if (!cleanUser || !isWebPushSupported()) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager?.getSubscription();
    if (!subscription) return;
    await fetch(buildPushApiUrl('/api/push/unsubscribe'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-username': cleanUser,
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
    createdAt?: string;
  };
}): Promise<boolean> {
  if (typeof window === 'undefined' || isGasRuntime()) return false;
  const cleanUser = String(params.username || '').trim();
  if (!cleanUser) return false;
  try {
    const res = await fetch(buildPushApiUrl('/api/push/dispatch'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-username': cleanUser,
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
  if (!cleanUser) return;
  try {
    await fetch(buildPushApiUrl('/api/push/badge-sync'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-username': cleanUser,
      },
      body: JSON.stringify(payload),
    });
  } catch {
    // non-blocking best-effort sync
  }
}
