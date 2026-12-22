self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification('Roll it', {
    body: event.data?.text() || 'A campaign update is available.',
    icon: '/icon-192.png', tag: 'roll-it-update'
  }))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil(self.clients.openWindow('/'))
})

// Never cache the authenticated report or replay a control request.
self.addEventListener('fetch', event => {
  const request = event.request
  if (request.mode !== 'navigate' || new URL(request.url).pathname !== '/') return
  event.respondWith(fetch(request).catch(() => new Response(
    '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Roll it offline</title><h1>Roll it is offline</h1>' +
    '<p>Connect to Tailscale and check that the monitor is running.</p><a href="/">Try again</a>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
  )))
})
