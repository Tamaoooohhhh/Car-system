import assert from 'node:assert/strict'
import {
  isValidColombianPhone,
  isValidEmail,
  isValidPassword,
  LOGIN_LOCKOUT_SECONDS,
  normalizeColombianPhone,
  normalizeEmail,
} from '../src/lib/auth-security.js'

assert.equal(isValidPassword('Abcdef1!'), true)
assert.equal(isValidPassword('Ábcdef1!'), true)
assert.equal(isValidPassword('abcdef1!'), false)
assert.equal(isValidPassword('Abcdefgh'), false)
assert.equal(isValidPassword('Abcdefg!'), false)
assert.equal(isValidPassword('Abcdef1'), false)
assert.equal(isValidPassword('Abcdef1Á'), false)
assert.equal(isValidPassword('Abcdefg1 '), false)
assert.equal(isValidPassword(`A${'a'.repeat(198)}1!`), false)

assert.equal(isValidColombianPhone('3001234567'), true)
assert.equal(isValidColombianPhone('314 746 2515'), true)
assert.equal(isValidColombianPhone('+57 314-746-2515'), true)
assert.equal(normalizeColombianPhone('+57 314 746 2515'), '3147462515')
assert.equal(isValidColombianPhone('6041234567'), false)
assert.equal(isValidColombianPhone('2001234567'), false)
assert.equal(isValidColombianPhone('300123456'), false)
assert.equal(isValidColombianPhone('30012345678'), false)
assert.equal(isValidColombianPhone('1234567'), false)

assert.equal(isValidEmail('Usuario@Gmail.com'), true)
assert.equal(normalizeEmail(' Usuario@Gmail.com '), 'usuario@gmail.com')
assert.equal(isValidEmail('nombre.apellido+1@mi-empresa.com.co'), true)
assert.equal(isValidEmail('a@b.c'), false)
assert.equal(isValidEmail('a@b.123'), false)
assert.equal(isValidEmail('a..b@gmail.com'), false)
assert.equal(isValidEmail('.a@gmail.com'), false)
assert.equal(isValidEmail('a@-dominio.com'), false)
assert.equal(isValidEmail('sin-arroba.com'), false)

assert.deepEqual(LOGIN_LOCKOUT_SECONDS, [60, 180, 300, 600, 3600])

console.log('Auth security checks passed.')
