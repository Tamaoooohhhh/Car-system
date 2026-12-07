import assert from 'node:assert/strict'
import { generateKeyPairSync, webcrypto } from 'node:crypto'
import {
  appendGoogleSheetProduct,
  appendQuoteToGoogleSheets,
  mapProductValues,
  parseImagenesProducto,
  readManagedProductCatalog,
  readProductCatalog,
  updateGoogleSheetProduct,
} from '../functions/_lib/google-sheets.js'

if (!globalThis.crypto) globalThis.crypto = webcrypto

const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
})
const env = {
  GOOGLE_SHEETS_ID: 'test_spreadsheet_123',
  GOOGLE_SERVICE_ACCOUNT_EMAIL: 'carsystem-sheets@example.iam.gserviceaccount.com',
  GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: privateKey.replace(/\n/g, '\\n'),
}
const productHeaders = [
  'sku', 'producto', 'categoria', 'precio_cop', 'marca', 'referencia_fabricante',
  'compatibilidad', 'especificacion', 'garantia_meses', 'proveedor',
]
const productRow = [
  'TST-01', 'Bomba de agua', 'Motor', 123000, 'Marca T', 'REF-01',
  'Modelo T 2018-2022', '16 válvulas', 24, 'Proveedor T',
]
const productRanges = [{ values: [productHeaders.slice(0, 9), productRow.slice(0, 9)] }]
const managedProductRanges = [{ values: [productHeaders, productRow] }]

const products = mapProductValues(productRanges)
assert.deepEqual(products, [{
  sku: 'TST-01',
  producto: 'Bomba de agua',
  categoria: 'Motor',
  precioCop: 123000,
  marca: 'Marca T',
  referencia: 'REF-01',
  compatibilidad: 'Modelo T 2018-2022',
  especificacion: '16 válvulas',
  garantiaMeses: 24,
  imagenUrl: null,
}])
assert.equal(products[0].precioCop, 123000)
assert.equal(JSON.stringify(products).includes('proveedor'), false)
assert.throws(
  () => mapProductValues([{ values: [['sku', 'producto', 'categoria']] }]),
  { code: 'google_sheets_productos_headers_invalid' },
)
assert.throws(
  () => mapProductValues([{ values: [
    productHeaders.slice(0, 9),
    productRow.slice(0, 9),
    ['tst-01', 'Bomba repetida', 'Motor', 123000, 'Marca T', 'REF-02', 'Modelo T', '16 válvulas', 24],
  ] }]),
  { code: 'google_sheets_duplicate_sku' },
)

const calls = []
let existingClient = false
const fetcher = async (input, init = {}) => {
  const url = new URL(input)
  calls.push({ url, init })
  if (url.href === 'https://oauth2.googleapis.com/token') {
    const form = new URLSearchParams(init.body)
    const assertion = form.get('assertion')
    assert.ok(assertion.split('.').length === 3)
    return Response.json({ access_token: 'test-access-token' })
  }
  if (url.pathname.endsWith('/values:batchGet')) {
    if (url.searchParams.getAll('ranges').includes('productos!A1:K1')) {
      // Sin columna imagen_url en este mock (formato antiguo de 10 columnas).
      return Response.json({ valueRanges: [{ values: [productHeaders] }] })
    }
    if (url.searchParams.getAll('ranges').includes('productos!A:I')) {
      return Response.json({ valueRanges: productRanges })
    }
    if (url.searchParams.getAll('ranges').includes('productos!A:J')) {
      return Response.json({ valueRanges: managedProductRanges })
    }
    return Response.json({
      valueRanges: [
        { values: [[
          'cliente_id', 'nombre', 'segmento', 'canal_preferido', 'ciudad', 'zona',
          'fecha_registro', 'contacto', 'telefono', 'vehiculo_o_especialidad',
          'condicion_pago', 'autoriza_tratamiento_datos',
        ]] },
        { values: [[
          'cotizacion_id', 'fecha', 'cliente_id', 'sku', 'cantidad', 'canal',
          'horas_respuesta', 'estado', 'motivo_perdida',
        ]] },
        { values: existingClient ? [['CLI-001']] : [] },
        { values: existingClient ? [['+57 300 111 2233']] : [] },
      ],
    })
  }
  assert.ok(['POST', 'PUT'].includes(init.method))
  assert.equal(init.headers.Authorization, 'Bearer test-access-token')
  assert.ok(url.searchParams.get('valueInputOption') === 'RAW')
  return Response.json({ updates: { updatedRows: JSON.parse(init.body).values.length } })
}

assert.deepEqual(await readProductCatalog(env, fetcher), products)
assert.deepEqual(await readManagedProductCatalog(env, fetcher), [{ ...products[0], proveedor: 'Proveedor T' }])

// Con columna imagen_url en la hoja (formato nuevo de 11 columnas).
const imageUrl = 'https://pub-fd964ff3337b4969880ea50af25dc95d.r2.dev/CarSystem/EL-401%20Bateria%2012V%2060Ah%20-%201%20principal.png'
const imageUrl2 = 'https://pub-fd964ff3337b4969880ea50af25dc95d.r2.dev/CarSystem/EL-401%20Bateria%2012V%2060Ah%20-%202%20frontal.png'
const imageUrl3 = 'https://pub-fd964ff3337b4969880ea50af25dc95d.r2.dev/CarSystem/EL-401%20Bateria%2012V%2060Ah%20-%203%20planta.png'
const publicHeadersConImagen = [...productHeaders.slice(0, 9), 'imagen_url']
const managedHeadersConImagen = [...productHeaders, 'imagen_url']
const productRowConImagen = [...productRow, `${imageUrl}|${imageUrl2}|${imageUrl3}`]
const fetcherConImagen = async (input, init = {}) => {
  const url = new URL(input)
  if (url.href === 'https://oauth2.googleapis.com/token') return Response.json({ access_token: 'test-access-token' })
  if (url.pathname.endsWith('/values:batchGet')) {
    if (url.searchParams.getAll('ranges').includes('productos!A1:K1')) {
      return Response.json({ valueRanges: [{ values: [managedHeadersConImagen] }] })
    }
    if (url.searchParams.getAll('ranges').includes('productos!A:K')) {
      return Response.json({ valueRanges: [{ values: [managedHeadersConImagen, productRowConImagen] }] })
    }
    throw new Error(`Unexpected range: ${url.searchParams.getAll('ranges')}`)
  }
  return Response.json({ updates: { updatedRows: 1 } })
}
const catalogoConImagen = await readProductCatalog(env, fetcherConImagen)
assert.equal(catalogoConImagen[0].imagenUrl, `${imageUrl}|${imageUrl2}|${imageUrl3}`)
const gestionadoConImagen = await readManagedProductCatalog(env, fetcherConImagen)
assert.equal(gestionadoConImagen[0].imagenUrl, `${imageUrl}|${imageUrl2}|${imageUrl3}`)
assert.equal(gestionadoConImagen[0].proveedor, 'Proveedor T')

// También acepta el encabezado "image_url" en la columna K para lectura y escritura.
const headersImageUrl = [...productHeaders, 'image_url']
const rowImageUrlConEspacios = [...productRow, 'https://pub-fd964ff3337b4969880ea50af25dc95d.r2.dev/CarSystem/FR-101 - 1 principal.png']
const writeCallsImageUrl = []
const fetcherImageUrl = async (input, init = {}) => {
  const url = new URL(input)
  if (url.href === 'https://oauth2.googleapis.com/token') return Response.json({ access_token: 'test-access-token' })
  if (url.pathname.endsWith('/values:batchGet')) {
    if (url.searchParams.getAll('ranges').includes('productos!A1:K1')) {
      return Response.json({ valueRanges: [{ values: [headersImageUrl] }] })
    }
    if (url.searchParams.getAll('ranges').includes('productos!A:K')) {
      return Response.json({ valueRanges: [{ values: [headersImageUrl, rowImageUrlConEspacios] }] })
    }
    throw new Error(`Unexpected range: ${url.searchParams.getAll('ranges')}`)
  }
  writeCallsImageUrl.push({ url, init })
  return Response.json({ updates: { updatedRows: 1 } })
}
const mappedImageUrl = mapProductValues([{ values: [headersImageUrl, rowImageUrlConEspacios] }])
assert.equal(mappedImageUrl[0].imagenUrl, imageUrl.replace('EL-401%20Bateria%2012V%2060Ah', 'FR-101'))
const catalogoImageUrl = await readProductCatalog(env, fetcherImageUrl)
assert.equal(catalogoImageUrl[0].imagenUrl, 'https://pub-fd964ff3337b4969880ea50af25dc95d.r2.dev/CarSystem/FR-101%20-%201%20principal.png')
assert.deepEqual(
  parseImagenesProducto(`${imageUrl}\n${imageUrl2}`),
  [imageUrl, imageUrl2],
)
await appendGoogleSheetProduct(env, { ...products[0], sku: 'TST-03', proveedor: 'Proveedor T', imagenUrl: imageUrl }, fetcherImageUrl)
assert.equal(decodeURIComponent(writeCallsImageUrl[0].url.pathname).includes('productos!A:K'), true)
assert.equal(JSON.parse(writeCallsImageUrl[0].init.body).values[0][10], imageUrl)
await updateGoogleSheetProduct(env, 'TST-01', { ...products[0], proveedor: 'Proveedor T', imagenUrl: imageUrl2 }, fetcherImageUrl)
assert.equal(decodeURIComponent(writeCallsImageUrl[1].url.pathname).includes('productos!A2:K2'), true)
assert.equal(JSON.parse(writeCallsImageUrl[1].init.body).values[0][10], imageUrl2)

calls.length = 0
await appendGoogleSheetProduct(env, { ...products[0], sku: 'TST-02', proveedor: 'Proveedor T' }, fetcher)
const productAppend = calls.find(({ url }) => url.pathname.includes(':append'))
assert.equal(decodeURIComponent(productAppend.url.pathname).includes('productos!A:J'), true)
assert.equal(productAppend.url.searchParams.get('valueInputOption'), 'RAW')
assert.deepEqual(JSON.parse(productAppend.init.body).values[0], ['TST-02', ...productRow.slice(1)])

await assert.rejects(
  appendGoogleSheetProduct(env, { ...products[0], proveedor: 'Proveedor T' }, fetcher),
  { code: 'google_sheets_duplicate_sku' },
)

calls.length = 0
await updateGoogleSheetProduct(env, 'TST-01', { ...products[0], proveedor: 'Proveedor actualizado' }, fetcher)
const productUpdate = calls.find(({ url }) => url.pathname.includes('values/productos'))
assert.equal(productUpdate.init.method, 'PUT')
assert.equal(productUpdate.url.searchParams.get('valueInputOption'), 'RAW')
assert.deepEqual(JSON.parse(productUpdate.init.body).values[0], [
  ...productRow.slice(0, 9),
  'Proveedor actualizado',
])

calls.length = 0
await appendQuoteToGoogleSheets(env, {
  client: {
    id: 'client-123',
    name: 'Cliente de prueba',
    type: 'individual',
    phone: '+573001112233',
    make: 'Marca T',
    line: 'Modelo T',
    year: 2020,
  },
  quote: {
    id: 'quote-123',
    submittedAt: '2026-12-06T15:00:00.000Z',
    source: 'specific_part',
    description: 'Bomba de agua',
  },
  items: [{ sku: 'TST-01', quantity: 2 }],
}, fetcher)

const appendCalls = calls.filter(({ url }) => url.pathname.includes(':append'))
assert.equal(appendCalls.length, 2)
const clientAppend = appendCalls.find(({ url }) => url.pathname.includes('clientes'))
const quoteAppend = appendCalls.find(({ url }) => url.pathname.includes('cotizaciones'))
assert.equal(JSON.parse(clientAppend.init.body).values[0][0], 'client-123')
assert.equal(JSON.parse(clientAppend.init.body).values[0][11], 'Sí')
assert.deepEqual(JSON.parse(quoteAppend.init.body).values[0], [
  'quote-123',
  '2026-12-06T15:00:00.000Z',
  'client-123',
  'TST-01',
  2,
  'Chatbot',
  '',
  'Pendiente',
  '',
])

existingClient = true
calls.length = 0
await appendQuoteToGoogleSheets(env, {
  client: {
    id: 'client-456',
    name: 'Cliente existente',
    type: 'individual',
    phone: '+573001112233',
    make: '',
    line: '',
    year: '',
  },
  quote: {
    id: 'quote-456',
    submittedAt: '2026-12-06T15:01:00.000Z',
    source: 'specific_part',
    description: 'Pieza especial',
  },
  items: [],
}, fetcher)
const existingClientAppends = calls.filter(({ url }) => url.pathname.includes(':append'))
assert.equal(existingClientAppends.length, 1)
assert.equal(existingClientAppends[0].url.pathname.includes('cotizaciones'), true)
assert.equal(JSON.parse(existingClientAppends[0].init.body).values[0][2], 'CLI-001')
assert.equal(JSON.parse(existingClientAppends[0].init.body).values[0][3], 'BAJO PEDIDO: Pieza especial')

console.log('Google Sheets integration checks passed.')
