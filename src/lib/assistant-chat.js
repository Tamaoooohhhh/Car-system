export function claveAlmacenamientoChat(accountId) {
  return accountId ? `carsystem.chat.account.${accountId}.v1` : 'carsystem.chat.guest.session.v1'
}

export function combinarMensajesChat(servidor, locales) {
  const usados = new Set()
  const mensajes = servidor.map((mensaje) => {
    const indiceLocal = locales.findIndex((local, index) => (
      !usados.has(index) && local.role === mensaje.role && local.content === mensaje.content
    ))
    if (indiceLocal < 0) return mensaje
    usados.add(indiceLocal)
    return {
      ...locales[indiceLocal],
      ...mensaje,
      formularioCotizacion: locales[indiceLocal].formularioCotizacion || mensaje.formularioCotizacion,
    }
  })

  locales.forEach((mensaje, index) => {
    if (!usados.has(index)) mensajes.push(mensaje)
  })
  return mensajes
}

export function agregarRespuestaChat(mensajes, texto, formularioCotizacion) {
  if (!texto) return mensajes
  const indiceExistente = mensajes.findIndex((mensaje) => mensaje.role === 'assistant' && mensaje.content === texto)
  if (indiceExistente >= 0) {
    if (!formularioCotizacion || mensajes[indiceExistente].formularioCotizacion) return mensajes
    return mensajes.map((mensaje, index) => index === indiceExistente ? { ...mensaje, formularioCotizacion: true } : mensaje)
  }
  return [...mensajes, {
    id: `reply-${Date.now()}`,
    role: 'assistant',
    content: texto,
    formularioCotizacion,
    created_at: new Date().toISOString(),
  }]
}
