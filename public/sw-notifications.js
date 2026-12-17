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
