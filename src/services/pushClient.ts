import { isGasBackendActive } from './gasBridge';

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

export type PushRegistrationResult =
  | 'subscribed'
  | 'permission-required'
  | 'unsupported'
  | 'unavailable';

export function isWebPushSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (isGasBackendActive()) return false;
  return (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export async function ensurePushSubscription(
  username: string
): Promise<PushRegistrationResult> {
  const cleanUser = String(username || '').trim();
  if (!cleanUser || !isWebPushSupported()) return 'unsupported';
  if (window.Notification.permission !== 'granted') return 'permission-required';

  try {
    const keyRes = await fetch('/api/push/public-key', {
      cache: 'no-store',
    });
    if (!keyRes.ok) return 'unavailable';
    const keyData = (await keyRes.json()) as { configured?: boolean; publicKey?: string };
    if (!keyData.configured || !keyData.publicKey) return 'unavailable';

    const registration = await navigator.serviceWorker.ready;
    if (!registration?.pushManager) return 'unsupported';

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
      });
    }

    const subJson = subscription.toJSON();
    const saveRes = await fetch('/api/push/subscribe', {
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
    await fetch('/api/push/unsubscribe', {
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
