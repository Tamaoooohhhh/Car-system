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

// Estado del D1 simulado para las dos etapas.
const etapas = [
  { id: 1, delayHours: 10, title: 'CarSystem: ¿Continuamos?', body: 'Retoma.', url: '/?asistente=abrir' },
  { id: 2, delayHours: 20, title: 'CarSystem: tenemos algo para ti', body: 'Promo.', url: '/?asistente=abrir' },
]
const stageLog = new Map() // `${conversationId}:${stageId}` -> { sentAt, claimedUntil }
const stageLogInserts = []

// Fecha del último mensaje de la conversación (la actualiza el test).
let ultimoMensajeAt = new Date(now - 24 * 60 * 60 * 1000).toISOString()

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
          if (query.includes('FROM assistant_push_stage_log') && query.includes('SELECT 1')) {
            const [conversationId, stageId] = params
            const registro = stageLog.get(`${conversationId}:${stageId}`)
            if (!registro) return null
            if (registro.sentAt) return { uno: 1 }
            if (registro.claimedUntil && registro.claimedUntil > params[2]) return { uno: 1 }
            return null
          }
          if (query.includes('FROM assistant_conversations c')) {
            const [conversationId, cutoff, stageId] = params
            if (ultimoMensajeAt > cutoff) return null
            if (Number(stageId) === 2) {
              const retoma = stageLog.get(`${conversationId}:1`)
              if (!retoma?.sentAt) return null
            }
            return { id: conversationId }
          }
          throw new Error(`Unexpected first query: ${query}`)
        },
        async all() {
          if (query.includes('SELECT id, delay_hours')) {
            return { results: etapas.map((e) => ({ id: e.id, delayHours: e.delayHours, title: e.title, body: e.body, url: e.url })) }
          }
          if (query.includes('SELECT DISTINCT conversation_id')) {
            return { results: [{ conversation_id: 'chat-1' }] }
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
          if (query.includes('INSERT INTO assistant_push_stage_log')) {
            const [conversationId, stageId, claimedUntil] = params
            const clave = `${conversationId}:${stageId}`
            const registro = stageLog.get(clave)
            if (registro?.sentAt || (registro?.claimedUntil && registro.claimedUntil > claimedUntil)) {
              return { meta: { changes: 0 } }
            }
            stageLog.set(clave, { sentAt: null, claimedUntil })
            stageLogInserts.push(clave)
            return { meta: { changes: 1 } }
          }
          if (query.includes('UPDATE assistant_push_stage_log')) {
            const [sentAt, conversationId, stageId] = params
            stageLog.set(`${conversationId}:${stageId}`, { sentAt, claimedUntil: null })
            return { meta: { changes: 1 } }
          }
          if (query.includes('DELETE FROM assistant_push_stage_log')) {
            const [conversationId, stageId] = params
            stageLog.delete(`${conversationId}:${stageId}`)
            return { meta: { changes: 1 } }
          }
          return { meta: { changes: 1 } }
        },
      }
    },
  },
}

// Corrección: isStillDue recibe (conversationId, stageId, delayHours, now) y consulta la conversación
// con bind(conversationId, cutoff). El stage_id para la promo se evalúa dentro del mock; el bind real
// solo lleva dos valores, así que detectamos la etapa por el log de retoma con el conversationId actual.
let etapaActual = null
const originalFirst = env.DB.prepare
env.DB.prepare = function (query) {
  const statement = originalFirst.call(this, query)
  const bind = statement.bind.bind(statement)
  statement.bind = (...values) => {
    if (query.includes('FROM assistant_conversations c') && etapaActual !== null) {
      return bind(...values, etapaActual)
    }
    return bind(...values)
  }
  return statement
}

let sentRequests = []
const fetcher = async (url, init) => {
  sentRequests.push({ url, init })
  return new Response(null, { status: 201 })
}

// Antes de 10 h no debe enviarse nada.
ultimoMensajeAt = new Date(now - 9 * 60 * 60 * 1000).toISOString()
assert.deepEqual(await processDueChatReminders(env, now, fetcher), { sent: 0, checked: 0 })
assert.equal(sentRequests.length, 0)

// A las 10 h: solo la etapa 1 (retoma).
ultimoMensajeAt = new Date(now - 10 * 60 * 60 * 1000).toISOString()
etapaActual = 1
assert.deepEqual(await processDueChatReminders(env, now, fetcher), { sent: 1, checked: 1 })
assert.equal(sentRequests.length, 1)
assert.equal(sentRequests[0].url, endpoint)
assert.equal(sentRequests[0].init.headers['Content-Encoding'], 'aes128gcm')
assert.equal(sentRequests[0].init.headers.TTL, '86400')

// Verificación del payload cifrado (Web Push aes128gcm).
const body = new Uint8Array(sentRequests[0].init.body)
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

const [, token] = sentRequests[0].init.headers.Authorization.match(/^vapid t=(.+), k=/)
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

// En la misma corrida, la etapa 2 (promo) no debe enviarse todavía: el mensaje tiene solo 10 h.
assert.deepEqual(await processDueChatReminders(env, now, fetcher), { sent: 0, checked: 0 })
assert.equal(sentRequests.length, 1)

// A las 20 h: la etapa 2 se envía solo si la etapa 1 ya se envió.
ultimoMensajeAt = new Date(now - 20 * 60 * 60 * 1000).toISOString()
etapaActual = 2
assert.deepEqual(await processDueChatReminders(env, now, fetcher), { sent: 1, checked: 1 })
assert.equal(sentRequests.length, 2)

// Descifrar el segundo envío (promo).
{
  const body2 = new Uint8Array(sentRequests[1].init.body)
  const salt2 = body2.subarray(0, 16)
  const serverKeyLength2 = body2[20]
  const serverPublicKey2 = body2.subarray(21, 21 + serverKeyLength2)
  const ciphertext2 = body2.subarray(21 + serverKeyLength2)
  const serverKey2 = await crypto.subtle.importKey('raw', serverPublicKey2, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const sharedSecret2 = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: serverKey2 }, clientKeys.privateKey, 256))
  const authPrk2 = await hmac(authSecret, sharedSecret2)
  const ikm2 = await hkdfExpand(authPrk2, concatBytes(new TextEncoder().encode('WebPush: info\0'), clientPublicKey, serverPublicKey2), 32)
  const contentPrk2 = await hmac(salt2, ikm2)
  const key2 = await hkdfExpand(contentPrk2, new TextEncoder().encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce2 = await hkdfExpand(contentPrk2, new TextEncoder().encode('Content-Encoding: nonce\0'), 12)
  const aesKey2 = await crypto.subtle.importKey('raw', key2, 'AES-GCM', false, ['decrypt'])
  const plaintext2 = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce2, tagLength: 128 }, aesKey2, ciphertext2))
  const promo = JSON.parse(new TextDecoder().decode(plaintext2.subarray(0, -1)))
  assert.equal(promo.title, 'CarSystem: tenemos algo para ti')
}

// Reinicio: si ambas etapas están pendientes y el mensaje ya tiene 20 h,
// en una sola pasada solo se envía la retoma (etapa 1); la promo espera a la siguiente.
stageLog.clear()
sentRequests = []
etapaActual = 2
ultimoMensajeAt = new Date(now - 20 * 60 * 60 * 1000).toISOString()
assert.deepEqual(await processDueChatReminders(env, now, fetcher), { sent: 1, checked: 1 })
assert.equal(sentRequests.length, 1)

// El envío de la pasada de reinicio corresponde a la retoma, no a la promo.
{
  const bodyR = new Uint8Array(sentRequests[0].init.body)
  const saltR = bodyR.subarray(0, 16)
  const lenR = bodyR[20]
  const spkR = bodyR.subarray(21, 21 + lenR)
  const ctR = bodyR.subarray(21 + lenR)
  const skR = await crypto.subtle.importKey('raw', spkR, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const ssR = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: skR }, clientKeys.privateKey, 256))
  const prkR = await hmac(authSecret, ssR)
  const ikmR = await hkdfExpand(prkR, concatBytes(new TextEncoder().encode('WebPush: info\0'), clientPublicKey, spkR), 32)
  const cprkR = await hmac(saltR, ikmR)
  const keyR = await hkdfExpand(cprkR, new TextEncoder().encode('Content-Encoding: aes128gcm\0'), 16)
  const nonceR = await hkdfExpand(cprkR, new TextEncoder().encode('Content-Encoding: nonce\0'), 12)
  const aesR = await crypto.subtle.importKey('raw', keyR, 'AES-GCM', false, ['decrypt'])
  const plainR = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonceR, tagLength: 128 }, aesR, ctR))
  const reinicio = JSON.parse(new TextDecoder().decode(plainR.subarray(0, -1)))
  assert.equal(reinicio.title, 'CarSystem: ¿Continuamos?')
}

// En la siguiente corrida (retoma ya enviada) sí va la promo.
sentRequests = []
assert.deepEqual(await processDueChatReminders(env, now, fetcher), { sent: 1, checked: 1 })
assert.equal(sentRequests.length, 1)

console.log('Assistant browser push reminder checks passed.')
