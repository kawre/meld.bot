self.addEventListener('push', (event) => {
  const { title, body, chat } = event.data.json()
  event.waitUntil(self.registration.showNotification(title, { body, tag: chat ?? 'meldbot', renotify: true, icon: '/pwa-192x192.png', data: { chat } }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const { chat } = event.notification.data ?? {}
  event.waitUntil((async () => {
    const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const page = pages.find(({ url }) => new URL(url).pathname === '/')
    if (!page) return self.clients.openWindow(chat ? `/?chat=${encodeURIComponent(chat)}` : '/')
    page.postMessage({ openChat: chat })
    await page.focus()
  })())
})
