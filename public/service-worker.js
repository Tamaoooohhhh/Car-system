self.addEventListener('install', () => {
  // No esperamos precaché: el sitio ya funciona sin el SW y este solo entrega notificaciones.
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

function datosDeNotificacion(event) {
  if (event.data) {
    try {
      const data = event.data.json()
      if (data && typeof data === 'object') return data
    } catch {
      const texto = event.data.text()
      if (texto) return { body: texto }
    }
  }
  return {}
}

self.addEventListener('push', (event) => {
  const data = datosDeNotificacion(event)
  event.waitUntil(self.registration.showNotification(data.title || 'CarSystem', {
    body: data.body || 'Tienes una notificación del asistente.',
    icon: '/logo.png',
    badge: '/logo.png',
    tag: data.tag || 'carsystem-assistant',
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
