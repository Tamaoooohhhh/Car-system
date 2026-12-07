const encoder = new TextEncoder()
const RECORD_SIZE = 4096

function concatBytes(...values) {
  const length = values.reduce((total, value) => total + value.length, 0)
  const output = new Uint8Array(length)
  let offset = 0
  for (const value of values) {
    output.set(value, offset)
    offset += value.length
  }
  return output
}

function decodeBase64Url(value) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(normalized + '='.repeat((4 - normalized.length % 4) % 4))
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

function encodeBase64Url(value) {
  let binary = ''
  for (let offset = 0; offset < value.length; offset += 0x8000) {
    binary += String.fromCharCode(...value.subarray(offset, offset + 0x8000))
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

async function hmac(keyBytes, data) {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, data))
}

async function hkdfExpand(prk, info, length) {
  const blocks = []
  let previous = new Uint8Array()
  for (let counter = 1; blocks.reduce((total, block) => total + block.length, 0) < length; counter += 1) {
    previous = await hmac(prk, concatBytes(previous, info, new Uint8Array([counter])))
    blocks.push(previous)
  }
  return concatBytes(...blocks).subarray(0, length)
}

async function deriveEncryptionKeys(authSecret, sharedSecret, salt, clientPublicKey, serverPublicKey) {
  const authenticationPrk = await hmac(authSecret, sharedSecret)
  const inputKeyMaterial = await hkdfExpand(
    authenticationPrk,
    concatBytes(encoder.encode('WebPush: info\0'), clientPublicKey, serverPublicKey),
    32,
  )
  const contentPrk = await hmac(salt, inputKeyMaterial)
  const [contentEncryptionKey, nonce] = await Promise.all([
    hkdfExpand(contentPrk, encoder.encode('Content-Encoding: aes128gcm\0'), 16),
    hkdfExpand(contentPrk, encoder.encode('Content-Encoding: nonce\0'), 12),
  ])
  return { contentEncryptionKey, nonce }
}

async function encryptPayload(subscription, payload) {
  const clientPublicKey = decodeBase64Url(subscription.p256dh)
  const authSecret = decodeBase64Url(subscription.auth)
  const clientKey = await crypto.subtle.importKey(
    'raw',
    clientPublicKey,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  )
  const serverKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  )
  const serverPublicKey = new Uint8Array(await crypto.subtle.exportKey('raw', serverKeyPair.publicKey))
  const sharedSecret = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'ECDH', public: clientKey },
    serverKeyPair.privateKey,
    256,
  ))
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const { contentEncryptionKey, nonce } = await deriveEncryptionKeys(
    authSecret,
    sharedSecret,
    salt,
    clientPublicKey,
    serverPublicKey,
  )
  const key = await crypto.subtle.importKey('raw', contentEncryptionKey, 'AES-GCM', false, ['encrypt'])
  const plaintext = concatBytes(encoder.encode(JSON.stringify(payload)), new Uint8Array([2]))
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce, tagLength: 128 },
    key,
    plaintext,
  ))
  const header = new Uint8Array(21)
  header.set(salt)
  new DataView(header.buffer).setUint32(16, RECORD_SIZE)
  header[20] = serverPublicKey.length
  return concatBytes(header, serverPublicKey, ciphertext)
}

async function createVapidAuthorization(endpoint, env, now = Date.now()) {
  const publicKey = decodeBase64Url(env.VAPID_PUBLIC_KEY || '')
  const privateKey = decodeBase64Url(env.VAPID_PRIVATE_KEY || '')
  if (!publicKey || publicKey.length !== 65 || publicKey[0] !== 4 || !privateKey || privateKey.length !== 32) {
    throw new Error('vapid_keys_not_configured')
  }
  if (!env.VAPID_SUBJECT || !/^mailto:|^https:\/\//.test(env.VAPID_SUBJECT)) {
    throw new Error('vapid_subject_not_configured')
  }
  const key = await crypto.subtle.importKey('jwk', {
    kty: 'EC',
    crv: 'P-256',
    x: encodeBase64Url(publicKey.subarray(1, 33)),
    y: encodeBase64Url(publicKey.subarray(33, 65)),
    d: encodeBase64Url(privateKey),
    ext: true,
    key_ops: ['sign'],
  }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const audience = new URL(endpoint).origin
  const header = encodeBase64Url(encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const claims = encodeBase64Url(encoder.encode(JSON.stringify({
    aud: audience,
    exp: Math.floor(now / 1000) + 12 * 60 * 60,
    sub: env.VAPID_SUBJECT,
  })))
  const unsignedToken = `${header}.${claims}`
  const signature = new Uint8Array(await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    encoder.encode(unsignedToken),
  ))
  return `vapid t=${unsignedToken}.${encodeBase64Url(signature)}, k=${env.VAPID_PUBLIC_KEY}`
}

export async function sendWebPush(subscription, payload, env, fetcher = fetch) {
  const authorization = await createVapidAuthorization(subscription.endpoint, env)
  const body = await encryptPayload(subscription, payload)
  const response = await fetcher(subscription.endpoint, {
    method: 'POST',
    headers: {
      Authorization: authorization,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
      Urgency: 'normal',
    },
    body,
  })
  if (response.status === 404 || response.status === 410) return { expired: true }
  if (!response.ok) throw new Error(`web_push_send_failed:${response.status}`)
  return { expired: false }
}
