function decodeBase64Url(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) return null
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  try {
    const binary = atob(normalized + '='.repeat((4 - normalized.length % 4) % 4))
    return Uint8Array.from(binary, (character) => character.charCodeAt(0))
  } catch {
    return null
  }
}

export function isSupportedPushEndpoint(value) {
  let endpoint
  try {
    endpoint = new URL(value)
  } catch {
    return false
  }
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || (endpoint.port && endpoint.port !== '443')) return false
  const hostname = endpoint.hostname.toLowerCase()
  return hostname === 'fcm.googleapis.com'
    || hostname === 'updates.push.services.mozilla.com'
    || hostname.endsWith('.push.services.mozilla.com')
    || hostname === 'web.push.apple.com'
    || hostname.endsWith('.notify.windows.com')
}

export function normalizePushSubscription(input) {
  if (!input || typeof input !== 'object' || !isSupportedPushEndpoint(input.endpoint)) return null
  const p256dh = input.keys?.p256dh
  const auth = input.keys?.auth
  const publicKey = decodeBase64Url(p256dh)
  const authSecret = decodeBase64Url(auth)
  if (!publicKey || publicKey.length !== 65 || publicKey[0] !== 4 || !authSecret || authSecret.length !== 16) return null
  return { endpoint: input.endpoint, p256dh, auth }
}
