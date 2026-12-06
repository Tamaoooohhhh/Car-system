const FIREBASE_HOSTS = new Set([
  'car-system-solution.web.app',
  'car-system-solution.firebaseapp.com',
])
const FIREBASE_API_BASE_URL = 'https://carsystem-demo.pages.dev'
const configuredApiBaseUrl = import.meta.env.VITE_API_BASE_URL
const API_BASE_URL = configuredApiBaseUrl
  || (typeof window !== 'undefined' && FIREBASE_HOSTS.has(window.location.hostname) ? FIREBASE_API_BASE_URL : '')
const AUTH_TOKEN_KEY = 'carsystem.auth.session.v1'

export function apiUrl(path) {
  return `${API_BASE_URL}${path}`
}

export function setAuthToken(token) {
  if (typeof window === 'undefined') return
  if (typeof token === 'string' && token) window.sessionStorage.setItem(AUTH_TOKEN_KEY, token)
  else window.sessionStorage.removeItem(AUTH_TOKEN_KEY)
}

export function clearAuthToken() {
  setAuthToken('')
}

export async function apiFetch(path, options = {}) {
  const headers = new Headers(options.headers || {})
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  if (typeof window !== 'undefined') {
    const token = window.sessionStorage.getItem(AUTH_TOKEN_KEY)
    if (token) headers.set('Authorization', `Bearer ${token}`)
  }
  return fetch(apiUrl(path), { ...options, headers, credentials: 'omit' })
}
