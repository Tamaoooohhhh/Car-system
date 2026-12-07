import assert from 'node:assert/strict'
import { toolCallsAllowed } from '../functions/_lib/assistant-policy.js'

const publicTools = [{ function: { name: 'preparar_solicitud' } }]
const internalTools = [
  { function: { name: 'registrar_caso' } },
  { function: { name: 'derivar_a_asesor' } },
]

const toolCall = (name, args = '{}') => ({
  id: 'call-1',
  type: 'function',
  function: { name, arguments: args },
})

assert.equal(toolCallsAllowed([toolCall('preparar_solicitud')], publicTools), true)
assert.equal(toolCallsAllowed([toolCall('registrar_caso')], publicTools), false)
assert.equal(toolCallsAllowed([toolCall('escribir_ventas')], publicTools), false)
assert.equal(toolCallsAllowed([toolCall('registrar_caso')], internalTools), true)
assert.equal(toolCallsAllowed([toolCall('preparar_solicitud')], internalTools), false)
assert.equal(toolCallsAllowed([toolCall('preparar_solicitud'), toolCall('escribir_ventas')], publicTools), false)
assert.equal(toolCallsAllowed([{ ...toolCall('preparar_solicitud'), type: 'other' }], publicTools), false)
assert.equal(toolCallsAllowed([{ ...toolCall('preparar_solicitud'), id: undefined }], publicTools), false)
assert.equal(toolCallsAllowed([], publicTools), false)

console.log('Assistant policy checks passed.')
