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
