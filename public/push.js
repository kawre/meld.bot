self.addEventListener('push', (event) => {
  event.waitUntil(show(event.data.json()))
})

async function show({ title, body, chat, face, again }) {
  const fallback = '/pwa-192x192.png'
  const icon = await self.notificationIcon?.(face)
  const notify = icon => self.registration.showNotification(title, { body, tag: chat ?? 'meldbot', renotify: !again, icon, data: { chat } })
  if (!icon) return notify(fallback)
  return notify(icon).catch(() => notify(fallback))
}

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
