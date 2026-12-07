const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets'
const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets'
const CLIENT_HEADERS = [
  'cliente_id',
  'nombre',
  'segmento',
  'canal_preferido',
  'ciudad',
  'zona',
  'fecha_registro',
  'contacto',
  'telefono',
  'vehiculo_o_especialidad',
  'condicion_pago',
  'autoriza_tratamiento_datos',
]
const QUOTE_HEADERS = [
  'cotizacion_id',
  'fecha',
  'cliente_id',
  'sku',
  'cantidad',
  'canal',
  'horas_respuesta',
  'estado',
  'motivo_perdida',
]
const PRODUCT_HEADERS = [
  'sku',
  'producto',
  'categoria',
  'precio_cop',
  'marca',
  'referencia_fabricante',
  'compatibilidad',
  'especificacion',
  'garantia_meses',
  'proveedor',
  'imagen_url',
]
const PUBLIC_PRODUCT_HEADERS = [
  ...PRODUCT_HEADERS.slice(0, 9),
  PRODUCT_HEADERS[10],
]

export class GoogleSheetsError extends Error {
  constructor(code, status = 0) {
    super(code)
    this.name = 'GoogleSheetsError'
    this.code = code
    this.status = status
  }
}

export function isGoogleSheetsConfigured(env) {
  return Boolean(
    env.GOOGLE_SHEETS_ID
    || env.GOOGLE_SERVICE_ACCOUNT_EMAIL
    || env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY,
  )
}

function configFrom(env) {
  const spreadsheetId = String(env.GOOGLE_SHEETS_ID || '').trim()
  const email = String(env.GOOGLE_SERVICE_ACCOUNT_EMAIL || '').trim()
  const privateKey = String(env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim()
  if (!spreadsheetId || !email || !privateKey) throw new GoogleSheetsError('google_sheets_config_incomplete')
  if (!/^[A-Za-z0-9_-]+$/.test(spreadsheetId) || !/^[^\s@]+@[^\s@]+$/.test(email)) {
    throw new GoogleSheetsError('google_sheets_config_invalid')
  }
  if (!privateKey.includes('-----BEGIN PRIVATE KEY-----') || !privateKey.includes('-----END PRIVATE KEY-----')) {
    throw new GoogleSheetsError('google_sheets_key_invalid')
  }
  return { spreadsheetId, email, privateKey }
}

function base64Url(bytes) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
}

function encodeJson(value) {
  return base64Url(new TextEncoder().encode(JSON.stringify(value)))
}

function pemBytes(pem) {
  const encoded = pem
    .replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----/g, '')
    .replace(/\s/g, '')
  const binary = atob(encoded)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

async function accessToken(config, fetcher) {
  const now = Math.floor(Date.now() / 1000)
  const assertionPayload = `${encodeJson({ alg: 'RS256', typ: 'JWT' })}.${encodeJson({
    iss: config.email,
    scope: SHEETS_SCOPE,
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600,
  })}`
  let key
  try {
    key = await crypto.subtle.importKey(
      'pkcs8',
      pemBytes(config.privateKey),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['sign'],
    )
  } catch {
    throw new GoogleSheetsError('google_sheets_key_invalid')
  }
  const signature = new Uint8Array(await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(assertionPayload),
  ))
  const assertion = `${assertionPayload}.${base64Url(signature)}`
  const response = await fetcher(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  })
  const data = await response.json()
  if (!response.ok || typeof data.access_token !== 'string') {
    throw new GoogleSheetsError('google_sheets_auth_failed', response.status)
  }
  return data.access_token
}

async function sheetsRequest(config, token, path, init, fetcher) {
  const separator = path.startsWith('?') ? '' : '/'
  const response = await fetcher(`${API_BASE}/${encodeURIComponent(config.spreadsheetId)}${separator}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers || {}),
    },
  })
  const data = await response.json()
  if (!response.ok) throw new GoogleSheetsError('google_sheets_request_failed', response.status)
  return data
}

function rangeQuery(ranges) {
  const query = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE' })
  for (const range of ranges) query.append('ranges', range)
  return query.toString()
}

function assertHeaders(values, expected, tab) {
  const actual = (values?.[0] || []).map((value) => String(value).trim().toLowerCase())
  if (actual.length !== expected.length || expected.some((header, index) => actual[index] !== header)) {
    throw new GoogleSheetsError(`google_sheets_${tab}_headers_invalid`)
  }
}

function cell(row, index) {
  return row?.[index] === undefined || row[index] === null ? '' : row[index]
}

function text(value, maxLength) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength)
}

const MAX_IMAGENES_PRODUCTO = 3

// Acepta hasta 3 URLs separadas por "|". Cada una debe ser https con pathname
// imprimible (sin espacios ni comillas) para evitar inyección en atributos HTML.
export function parseImagenesProducto(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return []
  const urls = []
  for (const parte of raw.split('|')) {
    const url = parte.trim()
    if (!url) continue
    let parsed
    try {
      parsed = new URL(url)
    } catch {
      continue
    }
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) continue
    if (/[\s"'<>]/.test(url)) continue
    if (urls.length < MAX_IMAGENES_PRODUCTO && !urls.includes(parsed.toString())) urls.push(parsed.toString())
  }
  return urls
}

function imagenesColumna(urls) {
  return urls.join('|')
}

function mapProducts(values, headers, includeSupplier) {
  const rows = values?.[0]?.values || []
  assertHeaders(rows, headers, 'productos')

  const seen = new Set()
  const products = []
  for (let index = 1; index < rows.length; index += 1) {
    const row = rows[index] || []
    const sku = text(cell(row, 0), 64)
    const producto = text(cell(row, 1), 160)
    if (!sku && !producto) continue
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(sku) || !producto) {
      throw new GoogleSheetsError('google_sheets_product_row_invalid')
    }
    const uniqueSku = sku.toUpperCase()
    if (seen.has(uniqueSku)) throw new GoogleSheetsError('google_sheets_duplicate_sku')
    seen.add(uniqueSku)

    const rawPrice = cell(row, 3)
    const precioCop = rawPrice === '' ? null : Number(rawPrice)
    if (precioCop !== null && (!Number.isSafeInteger(precioCop) || precioCop < 1)) {
      throw new GoogleSheetsError('google_sheets_product_row_invalid')
    }
    const rawWarranty = cell(row, 8)
    const garantiaMeses = rawWarranty === '' ? null : Number(rawWarranty)
    if (garantiaMeses !== null && (!Number.isInteger(garantiaMeses) || garantiaMeses < 0 || garantiaMeses > 120)) {
      throw new GoogleSheetsError('google_sheets_product_row_invalid')
    }
    const product = {
      sku,
      producto,
      categoria: text(cell(row, 2), 80),
      precioCop,
      marca: text(cell(row, 4), 80),
      referencia: text(cell(row, 5), 100),
      compatibilidad: text(cell(row, 6), 500),
      especificacion: text(cell(row, 7), 500),
      garantiaMeses,
      imagenUrl: imagenesColumna(parseImagenesProducto(String(cell(row, 10) ?? ''))) || null,
    }
    if (includeSupplier) product.proveedor = text(cell(row, 9), 120)
    products.push(product)
  }
  return products
}

export function mapProductValues(valueRanges) {
  const values = valueRanges?.[0]?.values || []
  const ancho = values[0]?.length || 0
  // El ancho debe coincidir con un formato conocido: 9 (público), 10 (con proveedor) o 11 (con imágenes).
  if (![9, 10, 11].includes(ancho)) throw new GoogleSheetsError('google_sheets_productos_headers_invalid')
  const headers = ancho === PRODUCT_HEADERS.length ? PRODUCT_HEADERS : PUBLIC_PRODUCT_HEADERS.slice(0, ancho)
  return mapProducts(valueRanges, headers, ancho === PRODUCT_HEADERS.length)
}

export async function readProductCatalog(env, fetcher = fetch) {
  const config = configFrom(env)
  const token = await accessToken(config, fetcher)
  const query = rangeQuery(['productos!A:A'])
  const headers = await sheetsRequest(config, token, `values:batchGet?${query}`, { method: 'GET' }, fetcher)
  const headerRow = headers?.valueRanges?.[0]?.values?.[0] || []
  // Lectura compatible: si la hoja aún no tiene la columna imagen_url, se lee sin ella.
  const conImagen = String(headerRow[10] || '').trim().toLowerCase() === PRODUCT_HEADERS[10]
  const queryRange = conImagen ? 'productos!A:K' : 'productos!A:I'
  const response = await sheetsRequest(config, token, `values:batchGet?${rangeQuery([queryRange])}`, { method: 'GET' }, fetcher)
  const products = mapProducts(response.valueRanges, conImagen ? PRODUCT_HEADERS : PRODUCT_HEADERS.slice(0, 9), conImagen)
    .map(({ proveedor, ...publico }) => publico)
  if (!products.length) throw new GoogleSheetsError('google_sheets_catalog_empty')
  return products
}

export async function readManagedProductCatalog(env, fetcher = fetch) {
  const config = configFrom(env)
  const token = await accessToken(config, fetcher)
  const query = rangeQuery(['productos!A:A'])
  const headers = await sheetsRequest(config, token, `values:batchGet?${query}`, { method: 'GET' }, fetcher)
  const headerRow = headers?.valueRanges?.[0]?.values?.[0] || []
  const conImagen = String(headerRow[10] || '').trim().toLowerCase() === PRODUCT_HEADERS[10]
  const queryRange = conImagen ? 'productos!A:K' : 'productos!A:J'
  const response = await sheetsRequest(config, token, `values:batchGet?${rangeQuery([queryRange])}`, { method: 'GET' }, fetcher)
  const columnHeaders = conImagen ? PRODUCT_HEADERS : PRODUCT_HEADERS.slice(0, 10)
  const products = mapProducts(response.valueRanges, columnHeaders, true)
  if (!products.length) throw new GoogleSheetsError('google_sheets_catalog_empty')
  return products
}

function productValues(product) {
  const row = [
    product.sku,
    product.producto,
    product.categoria,
    product.precioCop,
    product.marca,
    product.referencia,
    product.compatibilidad,
    product.especificacion,
    product.garantiaMeses,
    product.proveedor,
  ]
  row.push(product.imagenUrl || '')
  return row
}

// Detecta si la pestaña productos ya tiene la columna imagen_url (K).
async function columnasProductos(config, token, fetcher) {
  const headers = await sheetsRequest(
    config,
    token,
    `values:batchGet?${rangeQuery(['productos!A:A'])}`,
    { method: 'GET' },
    fetcher,
  )
  const headerRow = headers?.valueRanges?.[0]?.values?.[0] || []
  const conImagen = String(headerRow[10] || '').trim().toLowerCase() === PRODUCT_HEADERS[10]
  const columnHeaders = conImagen ? PRODUCT_HEADERS : PRODUCT_HEADERS.slice(0, 10)
  const rangoLectura = conImagen ? 'productos!A:K' : 'productos!A:J'
  const rangoEscritura = conImagen ? 'productos!A:K' : 'productos!A:J'
  return { conImagen, columnHeaders, rangoLectura, rangoEscritura }
}

export async function appendGoogleSheetProduct(env, product, fetcher = fetch) {
  const config = configFrom(env)
  const token = await accessToken(config, fetcher)
  const { columnHeaders, rangoLectura, rangoEscritura, conImagen } = await columnasProductos(config, token, fetcher)
  const current = await sheetsRequest(
    config,
    token,
    `values:batchGet?${rangeQuery([rangoLectura])}`,
    { method: 'GET' },
    fetcher,
  )
  const products = mapProducts(current.valueRanges, columnHeaders, true)
  if (products.some((item) => item.sku.toUpperCase() === product.sku.toUpperCase())) {
    throw new GoogleSheetsError('google_sheets_duplicate_sku')
  }
  const values = productValues(product)
  await appendValues(config, token, rangoEscritura, [conImagen ? values : values.slice(0, 10)], fetcher)
}

export async function updateGoogleSheetProduct(env, sku, product, fetcher = fetch) {
  const config = configFrom(env)
  const token = await accessToken(config, fetcher)
  const { columnHeaders, rangoLectura, rangoEscritura, conImagen } = await columnasProductos(config, token, fetcher)
  const current = await sheetsRequest(
    config,
    token,
    `values:batchGet?${rangeQuery([rangoLectura])}`,
    { method: 'GET' },
    fetcher,
  )
  const rows = current.valueRanges?.[0]?.values || []
  assertHeaders(rows, columnHeaders, 'productos')
  const rowIndex = rows.findIndex((row, index) => index > 0 && text(cell(row, 0), 64).toUpperCase() === sku.toUpperCase())
  if (rowIndex < 1) throw new GoogleSheetsError('google_sheets_product_not_found', 404)
  const ultimaColumna = conImagen ? 'K' : 'J'
  const range = `productos!A${rowIndex + 1}:${ultimaColumna}${rowIndex + 1}`
  const path = `values/${encodeURIComponent(range)}?valueInputOption=RAW`
  const values = productValues({ ...product, sku: rows[rowIndex][0] })
  await sheetsRequest(config, token, path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ majorDimension: 'ROWS', values: [conImagen ? values : values.slice(0, 10)] }),
  }, fetcher)
}

function quoteRows({ client, quote, items }) {
  const segment = client.type === 'workshop' ? 'Taller' : 'Particular'
  const vehicle = [client.make, client.line, client.year].filter(Boolean).join(' ')
  const clientRow = [
    client.id,
    client.name,
    segment,
    '',
    '',
    '',
    quote.submittedAt,
    '',
    client.phone || '',
    vehicle,
    '',
    'Sí',
  ]
  const channel = quote.source === 'web_quote' ? 'Web' : 'Chatbot'
  const quoteItems = items.length
    ? items.map((item) => [item.sku, item.quantity])
    : [[`BAJO PEDIDO: ${text(quote.description, 200) || 'Pieza por identificar'}`, 1]]
  const rows = quoteItems.map(([sku, quantity]) => [
    quote.id,
    quote.submittedAt,
    client.id,
    sku,
    quantity,
    channel,
    '',
    'Pendiente',
    '',
  ])
  return { clientRow, quoteRows: rows }
}

function normalizedPhone(value) {
  const digits = String(value ?? '').replace(/\D/g, '')
  return digits.length > 10 && digits.startsWith('57') ? digits.slice(-10) : digits
}

async function appendValues(config, token, range, values, fetcher) {
  const path = `values/${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`
  return sheetsRequest(config, token, path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ majorDimension: 'ROWS', values }),
  }, fetcher)
}

export async function appendQuoteToGoogleSheets(env, record, fetcher = fetch) {
  const config = configFrom(env)
  const token = await accessToken(config, fetcher)
  const query = rangeQuery([
    'clientes!A1:L1',
    'cotizaciones!A1:I1',
    'clientes!A2:A',
    'clientes!I2:I',
  ])
  const headers = await sheetsRequest(config, token, `values:batchGet?${query}`, { method: 'GET' }, fetcher)
  assertHeaders(headers.valueRanges?.[0]?.values, CLIENT_HEADERS, 'clientes')
  assertHeaders(headers.valueRanges?.[1]?.values, QUOTE_HEADERS, 'cotizaciones')

  const phone = normalizedPhone(record.client.phone)
  const existingIds = headers.valueRanges?.[2]?.values || []
  const existingPhones = headers.valueRanges?.[3]?.values || []
  const matchingIds = phone
    ? existingPhones.flatMap((row, index) =>
      normalizedPhone(row?.[0]) === phone && existingIds[index]?.[0]
        ? [String(existingIds[index][0])]
        : [],
    )
    : []
  if (matchingIds.length > 1) throw new GoogleSheetsError('google_sheets_client_phone_ambiguous')

  const client = {
    ...record.client,
    id: matchingIds[0] || record.client.id,
  }
  const rows = quoteRows({ ...record, client })
  if (!matchingIds.length) await appendValues(config, token, 'clientes!A:L', [rows.clientRow], fetcher)
  await appendValues(config, token, 'cotizaciones!A:I', rows.quoteRows, fetcher)
}
