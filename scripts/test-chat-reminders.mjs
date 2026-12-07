import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { normalizePushSubscription } from '../functions/_lib/push-subscription.js'
import { processDueChatReminders } from '../workers/chat-reminders.js'

if (!globalThis.crypto) globalThis.crypto = webcrypto

const encodeBase64Url = (bytes) => Buffer.from(bytes).toString('base64url')
const decodeBase64Url = (value) => new Uint8Array(Buffer.from(value, 'base64url'))
const concatBytes = (...values) => {
  const output = new Uint8Array(values.reduce((length, value) => length + value.length, 0))
  let offset = 0
  for (const value of values) {
    output.set(value, offset)
    offset += value.length
  }
  return output
}
const hmac = async (keyBytes, data) => {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, data))
}
const hkdfExpand = async (prk, info, length) => {
  const blocks = []
  let previous = new Uint8Array()
  for (let counter = 1; blocks.reduce((total, block) => total + block.length, 0) < length; counter += 1) {
    previous = await hmac(prk, concatBytes(previous, info, new Uint8Array([counter])))
    blocks.push(previous)
  }
  return concatBytes(...blocks).subarray(0, length)
}

const now = Date.parse('2026-12-06T12:00:00.000Z')
const clientKeys = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
const clientPublicKey = new Uint8Array(await crypto.subtle.exportKey('raw', clientKeys.publicKey))
const authSecret = crypto.getRandomValues(new Uint8Array(16))
const endpoint = 'https://fcm.googleapis.com/fcm/send/test-subscription'
const subscription = {
  endpoint,
  keys: { p256dh: encodeBase64Url(clientPublicKey), auth: encodeBase64Url(authSecret) },
}
assert.deepEqual(normalizePushSubscription(subscription), {
  endpoint,
  p256dh: subscription.keys.p256dh,
  auth: subscription.keys.auth,
})
assert.equal(normalizePushSubscription({ ...subscription, endpoint: 'http://localhost/private' }), null)
assert.equal(normalizePushSubscription({ ...subscription, endpoint: 'https://attacker.example/push' }), null)

const vapidKeys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
const vapidJwk = await crypto.subtle.exportKey('jwk', vapidKeys.privateKey)
const vapidPublicKey = concatBytes(
  new Uint8Array([4]),
  decodeBase64Url(vapidJwk.x),
  decodeBase64Url(vapidJwk.y),
)
const env = {
  VAPID_PUBLIC_KEY: encodeBase64Url(vapidPublicKey),
  VAPID_PRIVATE_KEY: vapidJwk.d,
  VAPID_SUBJECT: 'mailto:soporte@example.com',
  DB: {
    prepare(query) {
      let params = []
      return {
        bind(...values) {
          params = values
          return this
        },
        async first() {
          if (query.includes('SELECT enabled FROM assistant_reminder_settings')) return { enabled: 1 }
          if (query.includes('FROM assistant_conversations c')) return { id: params[0] }
          throw new Error(`Unexpected first query: ${query}`)
        },
        async all() {
          if (query.includes('SELECT c.id AS conversation_id')) {
            return { results: lastMessageAt <= params[0] ? [{ conversation_id: 'chat-1', message_id: 'message-1' }] : [] }
          }
          if (query.includes('FROM assistant_push_subscriptions WHERE conversation_id')) {
            return {
              results: [{
                id: 'subscription-1',
                endpoint,
                p256dh: subscription.keys.p256dh,
                auth: subscription.keys.auth,
              }],
            }
          }
          throw new Error(`Unexpected all query: ${query}`)
        },
        async run() {
          return { meta: { changes: 1 } }
        },
      }
    },
  },
}

let sentRequest
const lastMessageAt = new Date(now - 24 * 60 * 60 * 1000).toISOString()
const fetcher = async (url, init) => {
  sentRequest = { url, init }
  return new Response(null, { status: 201 })
}

assert.deepEqual(await processDueChatReminders(env, now - 1, fetcher), { sent: 0, checked: 0 })
assert.equal(sentRequest, undefined)
assert.deepEqual(await processDueChatReminders(env, now, fetcher), { sent: 1, checked: 1 })
assert.equal(sentRequest.url, endpoint)
assert.equal(sentRequest.init.headers['Content-Encoding'], 'aes128gcm')
assert.equal(sentRequest.init.headers.TTL, '86400')

const body = new Uint8Array(sentRequest.init.body)
const salt = body.subarray(0, 16)
const recordSize = new DataView(body.buffer, body.byteOffset).getUint32(16)
const serverKeyLength = body[20]
assert.equal(recordSize, 4096)
assert.equal(serverKeyLength, 65)
const serverPublicKey = body.subarray(21, 21 + serverKeyLength)
const ciphertext = body.subarray(21 + serverKeyLength)
const serverKey = await crypto.subtle.importKey('raw', serverPublicKey, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
const sharedSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: serverKey }, clientKeys.privateKey, 256))
const authPrk = await hmac(authSecret, sharedSecret)
const inputKeyMaterial = await hkdfExpand(
  authPrk,
  concatBytes(new TextEncoder().encode('WebPush: info\0'), clientPublicKey, serverPublicKey),
  32,
)
const contentPrk = await hmac(salt, inputKeyMaterial)
const encryptionKey = await hkdfExpand(contentPrk, new TextEncoder().encode('Content-Encoding: aes128gcm\0'), 16)
const nonce = await hkdfExpand(contentPrk, new TextEncoder().encode('Content-Encoding: nonce\0'), 12)
const aesKey = await crypto.subtle.importKey('raw', encryptionKey, 'AES-GCM', false, ['decrypt'])
const plaintext = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, aesKey, ciphertext))
assert.equal(plaintext[plaintext.length - 1], 2)
const notification = JSON.parse(new TextDecoder().decode(plaintext.subarray(0, -1)))
assert.equal(notification.title, 'CarSystem: ¿Continuamos?')
assert.equal(notification.url, '/?asistente=abrir')

const [, token] = sentRequest.init.headers.Authorization.match(/^vapid t=(.+), k=/)
const [header, claims, signature] = token.split('.')
const jwtClaims = JSON.parse(new TextDecoder().decode(decodeBase64Url(claims)))
assert.equal(jwtClaims.aud, 'https://fcm.googleapis.com')
assert.equal(jwtClaims.sub, env.VAPID_SUBJECT)
const publicVapidJwk = { ...vapidJwk }
delete publicVapidJwk.d
delete publicVapidJwk.key_ops
const publicVapidKey = await crypto.subtle.importKey('jwk', publicVapidJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
assert.equal(await crypto.subtle.verify(
  { name: 'ECDSA', hash: 'SHA-256' },
  publicVapidKey,
  decodeBase64Url(signature),
  new TextEncoder().encode(`${header}.${claims}`),
), true)

console.log('Assistant browser push reminder checks passed.')
