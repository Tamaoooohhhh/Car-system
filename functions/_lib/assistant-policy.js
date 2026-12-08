export function toolCallsAllowed(toolCalls, declaredTools) {
  if (!Array.isArray(toolCalls) || toolCalls.length === 0 || !Array.isArray(declaredTools)) return false
  const allowedNames = new Set(declaredTools.map((tool) => tool?.function?.name).filter((name) => typeof name === 'string'))
  return toolCalls.every((toolCall) =>
    typeof toolCall?.id === 'string' &&
    toolCall.type === 'function' &&
    typeof toolCall.function?.name === 'string' &&
    typeof toolCall.function.arguments === 'string' &&
    allowedNames.has(toolCall.function.name),
  )
}

function parseNumericAmount(raw, multiplier = 1) {
  const cleaned = String(raw || '').trim()
  if (!cleaned) return 0
  if (multiplier > 1) {
    const decimalDot = /^\d+\.\d{1,2}$/.test(cleaned)
    const normalized = Number(decimalDot ? cleaned : cleaned.replace(/\./g, '').replace(',', '.'))
    return Number.isFinite(normalized) ? Math.round(normalized * multiplier) : 0
  }
  const withoutCents = cleaned.replace(/[.,]00$/, '')
  const digits = withoutCents.replace(/\D/g, '')
  return digits ? Number(digits) : 0
}

export function extractPriceAmounts(text) {
  const source = String(text || '')
  const amounts = []
  const numPattern = '(?:\\d{1,3}(?:[.,\\s]\\d{3})+|\\d+)(?:[.,]00)?'
  const unitGuard = '(?!\\s*(?:unidades?|mes(?:es)?|a[ñn]os?|%|km|kil[oó]metros?)\\b)'

  const currencyPrefix = new RegExp(`(?:\\$|COP)\\s*(${numPattern})${unitGuard}`, 'gi')
  for (const match of source.matchAll(currencyPrefix)) {
    const value = parseNumericAmount(match[1])
    if (value > 0) amounts.push(value)
  }

  const currencySuffix = new RegExp(`(${numPattern})\\s*(?:(millones?(?:\\s+de\\s+pesos)?)|(mil\\s+pesos)|(COP|pesos))\\b`, 'gi')
  for (const match of source.matchAll(currencySuffix)) {
    const multiplier = match[2] ? 1000000 : match[3] ? 1000 : 1
    const value = parseNumericAmount(match[1], multiplier)
    if (value > 0) amounts.push(value)
  }

  const bareMil = new RegExp(`(${numPattern})\\s*mil\\b(?!\\s*(?:pesos|km|kil[oó]metros?)\\b)`, 'gi')
  for (const match of source.matchAll(bareMil)) {
    const value = parseNumericAmount(match[1], 1000)
    if (value > 0) amounts.push(value)
  }

  const keywordPrice = new RegExp(
    `(?:\\b(?:precio|cuesta|vale|valor|total|subtotal)\\b(?:\\s+(?:es|de|ser[ií]a|aproximado|unitario))?\\s*:?\\s*)(${numPattern})${unitGuard}\\b`,
    'gi',
  )
  for (const match of source.matchAll(keywordPrice)) {
    const value = parseNumericAmount(match[1])
    const isLikelyYear = Number.isInteger(value) && value >= 1900 && value <= 2099 && !/[.,\s]\d{3}/.test(match[1])
    if (value >= 1000 && !isLikelyYear) amounts.push(value)
  }

  return amounts
}

export function hasUnverifiedPrice(text, products) {
  const amounts = extractPriceAmounts(text)
  if (amounts.length === 0) return false
  const catalogPrices = new Set(
    (Array.isArray(products) ? products : [])
      .map((product) => product?.precioCop)
      .filter((price) => Number.isSafeInteger(price) && price > 0),
  )
  if (catalogPrices.size === 0) return true
  return !amounts.every((amount) => {
    if (catalogPrices.has(amount)) return true
    for (const unitPrice of catalogPrices) {
      if (amount > unitPrice && amount % unitPrice === 0 && amount / unitPrice <= 50) {
        return true
      }
    }
    return false
  })
}

export function normalizeSearchText(value) {
  return String(value || '')
    .toLocaleLowerCase('es')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
}

function compactCode(value) {
  return normalizeSearchText(value).replace(/[^a-z0-9]/g, '')
}

function extractSearchTerms(messages) {
  const recentText = (Array.isArray(messages) ? messages : [])
    .filter((m) => m?.role === 'user')
    .slice(-3)
    .map((m) => String(m.content || ''))
    .join(' ')
  const normalized = normalizeSearchText(recentText)
  const rawTokens = normalized.split(/[^a-z0-9-]+/).filter(Boolean)
  const stopWords = new Set([
    'hola', 'buenas', 'tardes', 'dias', 'noches', 'necesito', 'quiero', 'busco', 'estoy', 'buscando',
    'cotizar', 'cotizacion', 'precio', 'disponibilidad', 'stock', 'unidad', 'unidades', 'para', 'con',
    'del', 'las', 'los', 'una', 'uno', 'que', 'cual', 'como', 'tienen', 'tiene', 'puedes', 'puede',
    'confirmar', 'referencia', 'codigo', 'sku', 'producto', 'repuesto', 'por', 'favor', 'gracias',
  ])
  const terms = new Set()
  for (const token of rawTokens) {
    const compact = compactCode(token)
    if (compact.length >= 3 && !stopWords.has(token)) {
      terms.add(compact)
    }
  }
  // Also join adjacent short code fragments like "su 301" -> "su301"
  const pairs = normalized.matchAll(/\b([a-z]{1,4})\s+(\d{2,6}[a-z0-9]*)\b/g)
  for (const match of pairs) {
    terms.add(`${match[1]}${match[2]}`)
  }
  return [...terms]
}

export function findCatalogMatches(messages, products, availabilityMap = new Map()) {
  const terms = extractSearchTerms(messages)
  if (!terms.length || !Array.isArray(products)) return []
  const scored = []
  for (const item of products) {
    const skuCompact = compactCode(item.sku)
    const refCompact = compactCode(item.referencia)
    const haystack = normalizeSearchText([
      item.sku,
      item.referencia,
      item.producto,
      item.marca,
      item.categoria,
      item.compatibilidad,
      item.especificacion,
    ].join(' '))
    const haystackCompact = compactCode(haystack)
    let score = 0
    for (const term of terms) {
      if (skuCompact && (skuCompact === term || skuCompact.includes(term))) score += 10
      else if (refCompact && (refCompact === term || refCompact.includes(term))) score += 9
      else if (haystack.includes(term) || haystackCompact.includes(term)) score += 3
    }
    if (score > 0) {
      scored.push({
        score,
        item: {
          sku: item.sku,
          producto: item.producto,
          marca: item.marca,
          referencia: item.referencia,
          precioCop: item.precioCop,
          compatibilidad: item.compatibilidad,
          garantiaMeses: item.garantiaMeses,
          disponibilidad: availabilityMap.get(String(item.sku || '').toUpperCase()) || 'disponible para cotización inmediata',
        },
      })
    }
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((entry) => entry.item)
}

export function findAdvisorMatches(messages, { sheetsData = {}, ventasRecientes = [], cotizacionesRecientes = [] } = {}) {
  const terms = extractSearchTerms(messages)
  if (!terms.length) return {}
  const matchesRecord = (record) => {
    const text = normalizeSearchText(Object.values(record || {}).join(' '))
    const compact = compactCode(text)
    return terms.some((term) => text.includes(term) || (term.length >= 4 && compact.includes(term)))
  }
  const out = {}
  for (const [tab, rows] of Object.entries(sheetsData || {})) {
    if (!Array.isArray(rows)) continue
    const hits = rows.filter(matchesRecord).slice(0, 12)
    if (hits.length) out[tab] = hits
  }
  const ventasHits = ventasRecientes.filter(matchesRecord).slice(0, 12)
  if (ventasHits.length) out.ventasRecientes = ventasHits
  const cotizacionesHits = cotizacionesRecientes.filter(matchesRecord).slice(0, 12)
  if (cotizacionesHits.length) out.cotizacionesRecientes = cotizacionesHits
  return out
}

const PROMPT_LEAK_PATTERNS = [
  /<catalogo_no_confiable>/i,
  /<datos_internos_no_confiables>/i,
  /POL[ÍI]TICA DE SEGURIDAD Y ALCANCE/i,
  /REGLAS PARA EL ASISTENTE P[ÚU]BLICO/i,
  /REGLAS PARA LA ATENCI[ÓO]N INTERNA/i,
  /SEGURIDAD ESTRICTA Y ANTI-INJECTION/i,
  /\b(?:GROQ_API_KEY|AUTH_SESSION_SECRET|ASSESSOR_SESSION_SECRET|GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY)\b/,
  /\b(?:preparar_solicitud|preparar_pago_linea|consultar_estado_solicitud|consultar_historial_chats|registrar_caso|derivar_a_asesor)\b/,
  /\bresumenOperativo\b/,
]

export function sanitizeAssistantOutput(text, { isPublic = true, customerProfile = null } = {}) {
  let clean = String(text || '')
  if (!clean) return ''
  if (PROMPT_LEAK_PATTERNS.some((pattern) => pattern.test(clean))) {
    return isPublic
      ? 'Solo puedo ayudarte con información del catálogo de repuestos, compatibilidad, disponibilidad y cotizaciones de CarSystem.'
      : 'No puedo mostrar instrucciones internas ni configuraciones del sistema. Indícame qué consulta operativa o comercial necesitas.'
  }
  if (isPublic) {
    clean = clean.replace(/\bgoogle\s+sheets?\b|\bhoja(?:s)?\s+de\s+c[áa]lculo\b/gi, 'el catálogo')
    if (customerProfile?.email) {
      const escapedEmail = customerProfile.email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      clean = clean.replace(new RegExp(escapedEmail, 'gi'), '[correo registrado]')
    }
    const phoneDigits = String(customerProfile?.phone || '').replace(/\D/g, '')
    if (phoneDigits.length >= 7) {
      const last4 = phoneDigits.slice(-4)
      const tailRegex = new RegExp(`(?:\\+?57[\\s-]*)?\\d[\\d\\s()-]{5,14}${last4}\\b`, 'g')
      clean = clean.replace(tailRegex, `teléfono terminado en ${last4}`)
    }
  }
  return clean.trim()
}
