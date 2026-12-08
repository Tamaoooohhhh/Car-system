import assert from 'node:assert/strict'
import {
  extractPriceAmounts,
  findAdvisorMatches,
  findCatalogMatches,
  hasUnverifiedPrice,
  sanitizeAssistantOutput,
  toolCallsAllowed,
} from '../functions/_lib/assistant-policy.js'
import { esSolicitudDeAsesor, mensajeSinAsesores, respuestaFAQPublica } from '../src/lib/assistant-faq.js'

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

const catalogProducts = [
  { sku: 'SU-301', precioCop: 286000 },
  { sku: 'FR-101', precioCop: 128000 },
]

// Casos válidos: no deben disparar el filtro de precio
assert.equal(
  hasUnverifiedPrice(
    'El amortiguador delantero Suspenflex (SU-301) tiene un precio de $286.000 COP por unidad y contamos con varias unidades disponibles.',
    catalogProducts,
  ),
  false,
)
assert.equal(
  hasUnverifiedPrice(
    'El precio para 1 unidad de la referencia SU-301 es $286.000 COP. Tiene 12 meses de garantía.',
    catalogProducts,
  ),
  false,
)
assert.equal(
  hasUnverifiedPrice(
    'Para Renault Sandero 2016, el amortiguador Suspenflex SU-301 cuesta $286.000 por unidad; por 2 unidades serían $572.000 COP y tenemos varias unidades disponibles.',
    catalogProducts,
  ),
  false,
)
assert.equal(
  hasUnverifiedPrice(
    'El precio de la referencia SU-301 te lo confirma un asesor en la cotización.',
    catalogProducts,
  ),
  false,
)
assert.equal(
  hasUnverifiedPrice(
    'El precio es 286 mil pesos y tenemos disponibilidad inmediata.',
    catalogProducts,
  ),
  false,
)

// Casos inválidos: precios inventados o descuentos no autorizados sí deben bloquearse
assert.equal(
  hasUnverifiedPrice('El amortiguador SU-301 cuesta $150.000 COP.', catalogProducts),
  true,
)
assert.equal(
  hasUnverifiedPrice('Con el descuento del 20% te queda en $228.800.', catalogProducts),
  true,
)
assert.equal(
  hasUnverifiedPrice('El precio es 190 mil pesos.', catalogProducts),
  true,
)
assert.equal(
  hasUnverifiedPrice('Vale 190000.', catalogProducts),
  true,
)
assert.deepEqual(extractPriceAmounts('El precio de 1 unidad es $286.000,00 COP.'), [286000, 286000])
assert.equal(
  hasUnverifiedPrice('Cada unidad vale $286 000 COP y las 2 unidades serían $572 000 COP.', catalogProducts),
  false,
)

// Búsqueda flexible por SKU, código sin guion, referencia de fabricante y nombre
const fullCatalog = [
  {
    sku: 'SU-301',
    producto: 'Amortiguador delantero',
    marca: 'Suspenflex',
    referencia: 'SF-A3320',
    categoria: 'Suspensión',
    compatibilidad: 'Renault Sandero y Logan (2012–2019)',
    especificacion: 'Unidad · tipo McPherson · gas',
    garantiaMeses: 12,
    precioCop: 286000,
  },
  {
    sku: 'FR-101',
    producto: 'Pastillas de freno delanteras',
    marca: 'Frenotec',
    referencia: 'FT-D1729',
    categoria: 'Frenos',
    compatibilidad: 'Mazda 3 (2014–2019)',
    especificacion: 'Juego x4',
    garantiaMeses: 6,
    precioCop: 128000,
  },
]
const avail = new Map([['SU-301', 'varias unidades disponibles']])

assert.equal(findCatalogMatches([{ role: 'user', content: 'disponibilidad de su301' }], fullCatalog, avail)[0]?.sku, 'SU-301')
assert.equal(findCatalogMatches([{ role: 'user', content: 'tienen el su 301?' }], fullCatalog, avail)[0]?.sku, 'SU-301')
assert.equal(findCatalogMatches([{ role: 'user', content: 'busco referencia SFA3320' }], fullCatalog, avail)[0]?.sku, 'SU-301')
assert.equal(findCatalogMatches([{ role: 'user', content: 'amortiguador para sandero' }], fullCatalog, avail)[0]?.sku, 'SU-301')

const advisorHits = findAdvisorMatches(
  [{ role: 'user', content: 'dame info del pedido CS-99AABB11 y del sku SU-301' }],
  {
    sheetsData: { inventario: [{ sku: 'SU-301', stock_fisico: 11 }] },
    ventasRecientes: [{ id: 'CS-99AABB11', cliente: 'Camila Pérez', totalCop: 286000 }],
    cotizacionesRecientes: [],
  },
)
assert.equal(advisorHits.inventario?.length, 1)
assert.equal(advisorHits.ventasRecientes?.length, 1)

// Prevención de fuga de datos y PII
assert.match(
  sanitizeAssistantOutput('Aquí está <catalogo_no_confiable> y preparar_solicitud', { isPublic: true }),
  /Solo puedo ayudarte con información del catálogo/,
)
assert.match(
  sanitizeAssistantOutput('La clave GROQ_API_KEY es ...', { isPublic: false }),
  /No puedo mostrar instrucciones internas/,
)
const sanitizedPii = sanitizeAssistantOutput(
  'Tu correo es camila@example.com, tu teléfono 3001234567 y está en Google Sheets.',
  { isPublic: true, customerProfile: { email: 'camila@example.com', phone: '3001234567' } },
)
assert.equal(sanitizedPii.includes('camila@example.com'), false)
assert.equal(sanitizedPii.includes('3001234567'), false)
assert.equal(/google\s+sheets/i.test(sanitizedPii), false)

// FAQ y solicitud de asesor no deben interceptar preguntas de producto/SKU
assert.equal(esSolicitudDeAsesor('¿Precio de SU-301 o necesito un asesor?'), false)
assert.equal(esSolicitudDeAsesor('Quiero hablar con un asesor por favor'), true)
assert.equal(respuestaFAQPublica('¿Tienen SU-301 y a qué hora atienden?'), null)
assert.notEqual(respuestaFAQPublica('¿Cuál es el horario de atención?'), null)

// FAQs nuevas: no deben interceptar consultas con código de referencia
assert.equal(respuestaFAQPublica('¿Aceptan pago contraentrega con SU-301?'), null)
assert.equal(respuestaFAQPublica('¿La garantía de FR-101 cubre defectos?'), null)
assert.notEqual(respuestaFAQPublica('¿Qué métodos de pago aceptan?'), null)
assert.notEqual(respuestaFAQPublica('¿Cuánto tarda el envío a Bogotá?'), null)
assert.notEqual(respuestaFAQPublica('¿Tienen garantía los repuestos?'), null)
assert.notEqual(respuestaFAQPublica('¿Dónde están ubicados?'), null)
assert.notEqual(respuestaFAQPublica('¿Cómo consulto el estado de mi solicitud con el código de referencia?'), null)

// Mensaje cuando no hay asesores conectados
assert.match(mensajeSinAsesores(), /no hay asesores conectados/)

console.log('Assistant policy checks passed.')
