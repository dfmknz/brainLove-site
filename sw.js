// Shows reminders as system notifications, which Android only allows from here.
// It saves no files, so visitors always get the latest version of the site.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL('./#today', self.registration.scope).href;
  e.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window' });
    if (!open) return self.clients.openWindow(url);
    await open.focus();
    open.postMessage('show-reminders');
  })());
});
