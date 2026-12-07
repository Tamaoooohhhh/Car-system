import assert from 'node:assert/strict'
import { isValidPassword, LOGIN_LOCKOUT_SECONDS } from '../src/lib/auth-security.js'

assert.equal(isValidPassword('Abcdef1!'), true)
assert.equal(isValidPassword('Ábcdef1!'), true)
assert.equal(isValidPassword('abcdef1!'), false)
assert.equal(isValidPassword('Abcdefgh'), false)
assert.equal(isValidPassword('Abcdefg!'), false)
assert.equal(isValidPassword('Abcdef1'), false)
assert.equal(isValidPassword('Abcdef1Á'), false)
assert.equal(isValidPassword('Abcdefg1 '), false)
assert.equal(isValidPassword(`A${'a'.repeat(198)}1!`), false)

assert.deepEqual(LOGIN_LOCKOUT_SECONDS, [60, 180, 300, 600, 3600])

console.log('Auth security checks passed.')
