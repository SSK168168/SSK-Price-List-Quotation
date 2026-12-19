const SSK_ALERT_TAG = 'ssk-live-alert';
const SSK_BADGE_CACHE = 'ssk-badge-state-v1';
const SSK_BADGE_URL = '/__ssk_badge_count__';

function resolveAssetUrl(rawUrl, fallbackFile) {
  const scopeBase =
    (self.registration && self.registration.scope) ||
    (self.location ? `${self.location.origin}/` : 'http://localhost/');
  if (typeof rawUrl === 'string' && rawUrl.trim()) {
    try {
      return new URL(rawUrl.trim(), scopeBase).href;
    } catch {
      // fall back below
    }
  }
  return new URL(fallbackFile, scopeBase).href;
}

function normalizeBadgeCount(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.floor(n));
}

function resolveNotificationTag(notificationId, explicitTag) {
  if (typeof explicitTag === 'string' && explicitTag.trim()) {
    return explicitTag.trim();
  }
  if (typeof notificationId === 'string' && notificationId.trim()) {
    return `ssk-notif-${notificationId.trim()}`;
  }
  return SSK_ALERT_TAG;
}

async function readSavedBadgeCount() {
  if (typeof self.caches === 'undefined') return 0;
  try {
    const cache = await self.caches.open(SSK_BADGE_CACHE);
    const res = await cache.match(SSK_BADGE_URL);
    if (!res) return 0;
    const data = await res.json();
    return normalizeBadgeCount(data && data.count);
  } catch {
    return 0;
  }
}

async function saveBadgeCount(count) {
  if (typeof self.caches === 'undefined') return;
  try {
    const cache = await self.caches.open(SSK_BADGE_CACHE);
    await cache.put(
      SSK_BADGE_URL,
      new Response(JSON.stringify({ count: normalizeBadgeCount(count), updatedAt: Date.now() }), {
        headers: { 'Content-Type': 'application/json' },
      })
    );
  } catch {
    // ignore storage errors
  }
}

async function updateBadgeSafe(count) {
  const normalized = normalizeBadgeCount(count);
  await saveBadgeCount(normalized);
  if (typeof self.navigator === 'undefined') return;
  try {
    if (normalized > 0 && typeof self.navigator.setAppBadge === 'function') {
      await self.navigator.setAppBadge(normalized);
    } else if (normalized === 0 && typeof self.navigator.clearAppBadge === 'function') {
      await self.navigator.clearAppBadge();
    } else if (normalized === 0 && typeof self.navigator.setAppBadge === 'function') {
      await self.navigator.setAppBadge(0);
    }
  } catch {
    // ignore unsupported contexts
  }
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

self.addEventListener('message', (event) => {
  const data = event && event.data ? event.data : {};
  if (data.type === 'SSK_SHOW_NOTIFICATION') {
    const title = String(data.title || 'SSK Price List');
    const body = String(data.body || '');
    const icon = resolveAssetUrl(data.icon, 'pwa-192x192.png');
    const badge = resolveAssetUrl(data.badge || icon, 'pwa-192x192.png');
    const badgeCount =
      typeof data.badgeCount === 'number' && Number.isFinite(data.badgeCount)
        ? normalizeBadgeCount(data.badgeCount)
        : 0;
    const notificationId = typeof data.notificationId === 'string' ? data.notificationId : '';
    const tag = resolveNotificationTag(notificationId, data.tag);

    event.waitUntil(
      Promise.all([
        self.registration.showNotification(title, {
          body,
          icon,
          badge,
          tag,
          renotify: true,
          timestamp: Date.now(),
          data: { notificationId, badgeCount },
        }),
        updateBadgeSafe(badgeCount),
      ])
    );
  } else if (data.type === 'SSK_SET_BADGE') {
    event.waitUntil(updateBadgeSafe(data.badgeCount));
  } else if (data.type === 'SSK_CLEAR_BADGE') {
    event.waitUntil(updateBadgeSafe(0));
  }
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : '' };
  }

  const title = String(payload.title || 'SSK Price List');
  const body = String(payload.body || 'มีการอัปเดตรายการใหม่');
  const notificationId = typeof payload.notificationId === 'string' ? payload.notificationId : '';
  const category = typeof payload.category === 'string' ? payload.category : 'system';
  const icon = resolveAssetUrl(payload.icon, 'pwa-192x192.png');
  const badge = resolveAssetUrl(payload.badge || icon, 'pwa-192x192.png');
  const tag = resolveNotificationTag(notificationId, payload.tag);

  const hasExplicitBadge =
    typeof payload.badgeCount === 'number' && Number.isFinite(payload.badgeCount);

  event.waitUntil(
    (async () => {
      const badgeCount = hasExplicitBadge
        ? normalizeBadgeCount(payload.badgeCount)
        : (await readSavedBadgeCount()) + 1;

      await Promise.all([
        self.registration.showNotification(title, {
          body,
          icon,
          badge,
          tag,
          renotify: true,
          timestamp: Date.now(),
          vibrate: [120, 60, 120],
          data: { notificationId, category, badgeCount },
        }),
        updateBadgeSafe(badgeCount),
      ]);
    })()
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      try {
        let appServerKey =
          event.oldSubscription &&
          event.oldSubscription.options &&
          event.oldSubscription.options.applicationServerKey;

        if (!appServerKey) {
          const scopeBase =
            (self.registration && self.registration.scope) ||
            (self.location ? `${self.location.origin}/` : '');
          const keyRes = await fetch(new URL('api/push/public-key', scopeBase).href, {
            cache: 'no-store',
          });
          if (keyRes.ok) {
            const keyData = await keyRes.json();
            if (keyData && keyData.publicKey) {
              appServerKey = urlBase64ToUint8Array(keyData.publicKey);
            }
          }
        }

        if (!appServerKey || !self.registration || !self.registration.pushManager) return;

        const nextSub = await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey,
        });

        const clients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });
        for (const client of clients) {
          client.postMessage({
            type: 'SSK_PUSH_SUBSCRIPTION_CHANGED',
            subscription: nextSub.toJSON(),
          });
        }
      } catch {
        // client will re-subscribe automatically on next open
      }
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification && event.notification.data ? event.notification.data : {};
  const notificationId = typeof data.notificationId === 'string' ? data.notificationId : '';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            client.postMessage({
              type: 'SSK_OPEN_NOTIFICATION',
              notificationId,
            });
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          const targetUrl = notificationId
            ? `./?notif=${encodeURIComponent(notificationId)}`
            : './';
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
