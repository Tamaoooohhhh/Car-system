export const LOGIN_FAILURE_LIMIT = 5
export const LOGIN_LOCKOUT_SECONDS = Object.freeze([60, 180, 300, 600, 3600])

export function isValidPassword(password) {
  return typeof password === 'string'
    && password.length >= 8
    && password.length <= 200
    && /\p{Lu}/u.test(password)
    && /\p{N}/u.test(password)
    && /[\p{P}\p{S}]/u.test(password)
}

export function normalizeColombianPhone(raw) {
  if (typeof raw !== 'string') return ''
  let digits = raw.replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('57') && digits[2] === '3') {
    digits = digits.slice(2)
  }
  return digits
}

export function isValidColombianPhone(raw) {
  const digits = normalizeColombianPhone(raw)
  return /^3\d{9}$/.test(digits)
}

export function normalizeEmail(raw) {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : ''
}

export function isValidEmail(raw) {
  const email = normalizeEmail(raw)
  if (!email || email.length > 254) return false
  const atIndex = email.indexOf('@')
  if (atIndex <= 0 || atIndex !== email.lastIndexOf('@')) return false
  const local = email.slice(0, atIndex)
  const domain = email.slice(atIndex + 1)
  if (local.length > 64 || domain.length > 253) return false
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local)) return false
  const labels = domain.split('.')
  if (labels.length < 2) return false
  const tld = labels[labels.length - 1]
  if (!/^[a-z]{2,24}$/i.test(tld)) return false
  return labels.every((label) =>
    label.length >= 1
    && label.length <= 63
    && /^[a-z0-9-]+$/i.test(label)
    && !label.startsWith('-')
    && !label.endsWith('-'),
  )
}
