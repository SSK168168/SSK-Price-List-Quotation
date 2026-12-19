const SSK_ALERT_TAG = 'ssk-live-alert';

function updateBadgeSafe(count) {
  const normalized = Math.max(0, Math.floor(Number(count) || 0));
  if (typeof self.navigator === 'undefined') return Promise.resolve();
  try {
    if (normalized > 0 && typeof self.navigator.setAppBadge === 'function') {
      return self.navigator.setAppBadge(normalized).catch(() => undefined);
    }
    if (normalized === 0 && typeof self.navigator.clearAppBadge === 'function') {
      return self.navigator.clearAppBadge().catch(() => undefined);
    }
    if (normalized === 0 && typeof self.navigator.setAppBadge === 'function') {
      return self.navigator.setAppBadge(0).catch(() => undefined);
    }
  } catch {
    // ignore unsupported contexts
  }
  return Promise.resolve();
}

self.addEventListener('message', (event) => {
  const data = event && event.data ? event.data : {};
  if (data.type === 'SSK_SHOW_NOTIFICATION') {
    const title = String(data.title || 'SSK Price List');
    const body = String(data.body || '');
    const icon = data.icon || './pwa-192x192.png';
    const badge = data.badge || icon;
    const badgeCount = Math.max(0, Number(data.badgeCount) || 0);
    const notificationId = typeof data.notificationId === 'string' ? data.notificationId : '';
    const tag = typeof data.tag === 'string' && data.tag ? data.tag : SSK_ALERT_TAG;

    event.waitUntil(
      Promise.all([
        self.registration.showNotification(title, {
          body,
          icon,
          badge,
          tag,
          renotify: true,
          data: { notificationId },
        }),
        updateBadgeSafe(badgeCount),
      ])
    );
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
  const badgeCount =
    typeof payload.badgeCount === 'number' && Number.isFinite(payload.badgeCount)
      ? Math.max(0, Math.floor(payload.badgeCount))
      : 1;

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, {
        body,
        icon: './pwa-192x192.png',
        badge: './pwa-192x192.png',
        tag: SSK_ALERT_TAG,
        renotify: true,
        data: { notificationId, category },
      }),
      updateBadgeSafe(badgeCount),
    ])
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
