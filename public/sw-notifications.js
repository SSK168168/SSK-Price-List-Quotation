const SSK_ALERT_TAG = 'ssk-live-alert';
const SSK_BADGE_CACHE = 'ssk-badge-state-v1';
const SSK_BADGE_URL = '/__ssk_badge_count__';
const SSK_PUSH_META_URL = '/__ssk_push_meta__';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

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

async function readSavedPushMeta() {
  if (typeof self.caches === 'undefined') return null;
  try {
    const cache = await self.caches.open(SSK_BADGE_CACHE);
    const res = await cache.match(SSK_PUSH_META_URL);
    if (!res) return null;
    const data = await res.json();
    if (!data || typeof data !== 'object') return null;
    return {
      username: typeof data.username === 'string' ? data.username.trim() : '',
      apiBase: typeof data.apiBase === 'string' ? data.apiBase.trim().replace(/\/+$/, '') : '',
    };
  } catch {
    return null;
  }
}

async function savePushMeta(meta) {
  if (typeof self.caches === 'undefined') return;
  try {
    const cache = await self.caches.open(SSK_BADGE_CACHE);
    if (!meta || !meta.username) {
      await cache.delete(SSK_PUSH_META_URL);
      return;
    }
    await cache.put(
      SSK_PUSH_META_URL,
      new Response(
        JSON.stringify({
          username: String(meta.username || '').trim(),
          apiBase: String(meta.apiBase || '').trim().replace(/\/+$/, ''),
          updatedAt: Date.now(),
        }),
        { headers: { 'Content-Type': 'application/json' } }
      )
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

async function showNotificationSafe(title, options) {
  try {
    await self.registration.showNotification(title, options);
  } catch {
    // Retry with minimal cross-platform options (older iOS/Android PWAs reject vibrate/renotify)
    try {
      await self.registration.showNotification(title, {
        body: options.body || '',
        icon: options.icon,
        badge: options.badge,
        tag: options.tag,
        data: options.data,
      });
    } catch {
      // ignore unrecoverable notification errors
    }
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
        showNotificationSafe(title, {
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
  } else if (data.type === 'SSK_SET_PUSH_META') {
    event.waitUntil(savePushMeta({ username: data.username, apiBase: data.apiBase }));
  } else if (data.type === 'SSK_CLEAR_PUSH_META') {
    event.waitUntil(savePushMeta(null));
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
        showNotificationSafe(title, {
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
        const meta = await readSavedPushMeta();
        const scopeBase =
          (self.registration && self.registration.scope) ||
          (self.location ? `${self.location.origin}/` : '');
        const apiUrl = (path) =>
          meta && meta.apiBase
            ? `${meta.apiBase}${path}`
            : new URL(path.replace(/^\//, ''), scopeBase).href;

        let appServerKey =
          event.oldSubscription &&
          event.oldSubscription.options &&
          event.oldSubscription.options.applicationServerKey;

        if (!appServerKey) {
          const keyRes = await fetch(apiUrl('/api/push/public-key'), {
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
        const nextSubJson = nextSub.toJSON();

        // Directly re-register with server even when all app windows are completely closed
        if (meta && meta.username) {
          await fetch(apiUrl('/api/push/subscribe'), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-username': meta.username,
            },
            body: JSON.stringify({ subscription: nextSubJson }),
          }).catch(() => undefined);
        }

        const clients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });
        for (const client of clients) {
          client.postMessage({
            type: 'SSK_PUSH_SUBSCRIPTION_CHANGED',
            subscription: nextSubJson,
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
          const scopeBase =
            (self.registration && self.registration.scope) ||
            (self.location ? `${self.location.origin}/` : '/');
          const relTarget = notificationId
            ? `?notif=${encodeURIComponent(notificationId)}`
            : '';
          const absoluteTarget = new URL(relTarget, scopeBase).href;
          return self.clients.openWindow(absoluteTarget);
        }
        return undefined;
      })
  );
});
