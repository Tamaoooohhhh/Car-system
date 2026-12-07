self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data?.json() || {}
  } catch {
    data = { body: event.data?.text() || '' }
  }
  event.waitUntil(self.registration.showNotification(data.title || 'CarSystem', {
    body: data.body || 'Tienes una notificación del asistente.',
    icon: '/logo.png',
    badge: '/logo.png',
    tag: 'carsystem-assistant-reminder',
    data: { url: data.url || '/' },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/', self.location.origin)
  if (url.origin !== self.location.origin) return
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of windows) {
      if (new URL(client.url).origin !== self.location.origin) continue
      client.postMessage({ type: 'open-assistant' })
      await client.focus()
      return
    }
    await self.clients.openWindow(url.href)
  })())
})
