const CACHE_NAME = 'ssk-pwa-shell-v1';
const ALERT_TAG = 'ssk-live-alert';
const SHELL_FILES = [
  './',
  './index.html',
  './manifest.json',
  './pwa-192x192.png',
  './pwa-512x512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_FILES)).catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => undefined);
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});

self.addEventListener('message', (event) => {
  const payload = event.data || {};
  if (payload.type === 'SSK_SHOW_NOTIFICATION') {
    const title = payload.title || 'SSK Price List อัปเดตใหม่';
    const body = payload.body || 'มีการอัปเดตรายการสินค้าใหม่';
    const badgeCount = Number(payload.badgeCount || 0);

    event.waitUntil(
      Promise.all([
        self.registration.showNotification(title, {
          body,
          tag: payload.tag || ALERT_TAG,
          renotify: true,
          icon: './pwa-192x192.png',
          badge: './pwa-192x192.png',
          data: {
            url: './index.html',
            productId: payload.productId || ''
          }
        }),
        typeof self.navigator !== 'undefined' && typeof self.navigator.setAppBadge === 'function'
          ? (badgeCount > 0
              ? self.navigator.setAppBadge(badgeCount).catch(() => undefined)
              : self.navigator.clearAppBadge().catch(() => undefined))
          : Promise.resolve()
      ])
    );
  } else if (payload.type === 'SSK_CLEAR_BADGE') {
    if (typeof self.navigator !== 'undefined' && typeof self.navigator.clearAppBadge === 'function') {
      event.waitUntil(self.navigator.clearAppBadge().catch(() => undefined));
    }
  }
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : 'มีการอัปเดตข้อมูลสินค้า' };
  }

  const title = data.title || 'SSK Price List อัปเดตใหม่';
  const body = data.body || 'มีการเปลี่ยนแปลงข้อมูลสินค้าในระบบ';
  const badgeCount = Number(data.badgeCount || 1);

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, {
        body,
        tag: data.tag || ALERT_TAG,
        renotify: true,
        icon: './pwa-192x192.png',
        badge: './pwa-192x192.png',
        data: { url: './index.html' }
      }),
      typeof self.navigator !== 'undefined' && typeof self.navigator.setAppBadge === 'function'
        ? self.navigator.setAppBadge(badgeCount).catch(() => undefined)
        : Promise.resolve()
    ])
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || './index.html';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({ type: 'SSK_NOTIFICATION_CLICKED' });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
