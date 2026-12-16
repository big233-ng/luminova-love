/* Luminova service worker: installability + Web Push for closed tabs. */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = { title: 'Luminova Love', body: 'Something sweet is waiting.', url: '/' };
  try {
    if (event.data) payload = { ...payload, ...event.data.json() };
  } catch {
    if (event.data) payload.body = event.data.text();
  }
  const url = payload.url || '/';
  event.waitUntil(
    self.registration.showNotification(payload.title || 'Luminova Love', {
      body: payload.body || '',
      icon: '/icon.svg',
      badge: '/icon.svg',
      tag: payload.tag || 'luminova',
      renotify: Boolean(payload.tag),
      data: { url, tag: payload.tag || 'luminova' },
      actions: [
        { action: 'open', title: 'Open Luminova' },
        { action: 'dismiss', title: 'Dismiss' },
      ],
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin).href;
  const action = event.action;
  const focusWindow = (url) =>
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if (client.url === url && 'focus' in client) return client.focus();
      }
      return self.clients.openWindow(url);
    });
  if (action === 'dismiss') {
    event.waitUntil(Promise.resolve());
    return;
  }
  event.waitUntil(focusWindow(target));
});

/** When the browser drops a push subscription (key rotation / re-subscribe). */
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      const registration = self.registration;
      if (!registration.active) return;
      const result = await new Promise((resolve) => {
        const channel = new MessageChannel();
        const timer = setTimeout(() => { channel.port1.close(); resolve(null); }, 5000);
        channel.port1.onmessage = (message) => { clearTimeout(timer); resolve(message.data ?? null); };
        registration.active.postMessage({ type: 'LUMINOVA_VAPID_PUBLIC_KEY' }, [channel.port2]);
      });
      if (!result || !result.publicKey) return;
      const base64 = result.publicKey.replace(/-/g, '+').replace(/_/g, '/');
      const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
      const binary = atob(padded);
      const keyBytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) keyBytes[i] = binary.charCodeAt(i);
      let subscription;
      try {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes,
        });
      } catch {
        return;
      }
      try {
        const server = (result.serverUrl || self.location.origin).replace(/\/$/, '');
        await fetch(`${server}/api/push/subscribe`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subscription: subscription.toJSON() }),
        });
      } catch {
        // offline - the next push attempt will use the subscription
      }
    })(),
  );
});
