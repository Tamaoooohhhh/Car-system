export function claveAlmacenamientoChat(accountId) {
  return accountId ? `carsystem.chat.account.${accountId}.v1` : 'carsystem.chat.guest.session.v1'
}

export function combinarMensajesChat(servidor, locales) {
  const usados = new Set()
  const mensajes = servidor.map((mensaje) => {
    let indiceLocal = locales.findIndex((local, index) => (
      !usados.has(index) && Boolean(local.id) && local.id === mensaje.id
    ))
    if (indiceLocal < 0) {
      indiceLocal = locales.findIndex((local, index) => (
        !usados.has(index) && local.role === mensaje.role && local.content === mensaje.content
      ))
    }
    if (indiceLocal < 0) return mensaje
    usados.add(indiceLocal)
    const local = locales[indiceLocal]
    return {
      ...local,
      ...mensaje,
      clientKey: local.clientKey || local.id || mensaje.id,
      formularioCotizacion: local.formularioCotizacion || mensaje.formularioCotizacion,
      irAPago: local.irAPago || mensaje.irAPago,
    }
  })

  const extraLocales = []
  locales.forEach((mensaje, index) => {
    if (!usados.has(index)) extraLocales.push(mensaje)
  })
  if (!extraLocales.length) return mensajes

  const combinado = [...mensajes, ...extraLocales]
  combinado.sort((a, b) => {
    const ta = a?.created_at ? Date.parse(a.created_at) : 0
    const tb = b?.created_at ? Date.parse(b.created_at) : 0
    if (Number.isNaN(ta) || Number.isNaN(tb) || ta === tb) return 0
    return ta - tb
  })
  return combinado
}

export function agregarRespuestaChat(mensajes, texto, formularioCotizacion, irAPago = false) {
  if (!texto) return mensajes
  const indiceExistente = mensajes.findIndex((mensaje) => mensaje.role === 'assistant' && mensaje.content === texto)
  if (indiceExistente >= 0) {
    const existing = mensajes[indiceExistente]
    if ((!formularioCotizacion || existing.formularioCotizacion) && (!irAPago || existing.irAPago)) return mensajes
    return mensajes.map((mensaje, index) => index === indiceExistente
      ? { ...mensaje, formularioCotizacion: Boolean(existing.formularioCotizacion || formularioCotizacion), irAPago: Boolean(existing.irAPago || irAPago) }
      : mensaje)
  }
  return [...mensajes, {
    id: `reply-${Date.now()}`,
    role: 'assistant',
    content: texto,
    formularioCotizacion,
    irAPago,
    created_at: new Date().toISOString(),
  }]
}
