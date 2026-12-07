import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, History, MessageCircle, Send, Star, X } from 'lucide-react'
import { apiFetch } from '../lib/api.js'
import { agregarRespuestaChat, claveAlmacenamientoChat, combinarMensajesChat } from '../lib/assistant-chat.js'
import { esSolicitudDeAsesor, respuestaFAQPublica, respuestaSinConexion } from '../lib/assistant-faq.js'
import { useQuote } from '../lib/quote.jsx'

const SALUDO =
  'Hola, soy el asistente virtual de CarSystem. Si no encuentras una pieza en el catálogo, también podemos conseguirla bajo pedido. Si quieres preparar una solicitud, primero te pediré autorización antes de reunir tus datos.'

function chatVacio() {
  return { id: '', localId: '', token: '', status: 'open', botEnabled: true, rating: null, mensajes: [] }
}

function normalizarChat(saved) {
  if (!saved || typeof saved.id !== 'string') return chatVacio()
  return {
    id: saved.id,
    localId: typeof saved.localId === 'string' ? saved.localId : '',
    token: typeof saved.token === 'string' ? saved.token : '',
    status: saved.status || 'open',
    botEnabled: saved.botEnabled !== false,
    rating: saved.rating || null,
    updatedAt: saved.updatedAt || '',
    mensajes: Array.isArray(saved.mensajes) ? saved.mensajes : [],
  }
}

function decodeBase64Url(value) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(normalized + '='.repeat((4 - normalized.length % 4) % 4))
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

const CLAVE_AVISO_PUSH = 'carsystem.assistant.push.aviso.descartado'

function leerAvisoDescartado() {
  try { return window.localStorage.getItem(CLAVE_AVISO_PUSH) === '1' } catch { return false }
}

function compararClavesPush(suscripcion, claveEsperada) {
  const actual = suscripcion?.options?.applicationServerKey
  if (!actual || !claveEsperada) return false
  const bytes = actual instanceof ArrayBuffer ? new Uint8Array(actual) : new Uint8Array(actual.buffer ?? actual)
  if (bytes.length !== claveEsperada.length) return false
  return bytes.every((byte, index) => byte === claveEsperada[index])
}

function cargarEstadoChat(key, storage) {
  try {
    const saved = JSON.parse(storage.getItem(key) || 'null')
    if (!saved) return { chat: chatVacio(), historial: [] }
    return {
      chat: normalizarChat(saved.active || saved),
      historial: Array.isArray(saved.historial)
        ? saved.historial.map(normalizarChat).filter((conversation) => conversation.id || conversation.localId)
        : Array.isArray(saved.history)
          ? saved.history.map(normalizarChat).filter((conversation) => conversation.id || conversation.localId)
          : [],
    }
  } catch (error) {
    console.error('[assistant] No se pudo recuperar el historial del chat.', error)
    return { chat: chatVacio(), historial: [] }
  }
}

const SUGERENCIAS = [
  { texto: '¿Cómo solicito una cotización?', mensaje: '¿Cómo puedo solicitar una cotización?' },
  { texto: '¿Cuál es el horario?', mensaje: '¿Cuál es el horario de atención?' },
  {
    texto: '¿No ves la pieza que buscas? Podemos conseguirla bajo pedido.',
    mensaje: 'Estoy buscando una pieza que no veo en el catálogo. ¿Me ayudan a conseguirla bajo pedido?',
  },
]

export default function AssistantWidget({
  user = null,
  authLoading = false,
  origenSolicitud = 'assistant',
}) {
  const quote = useQuote()
  const [abierto, setAbierto] = useState(false)
  const [texto, setTexto] = useState('')
  const [cargando, setCargando] = useState(false)
  const accountId = user?.role === 'customer' ? String(user.id || user.email || '') : ''
  const storageKey = claveAlmacenamientoChat(accountId)
  const storage = accountId ? localStorage : sessionStorage
  const [chat, setChat] = useState(chatVacio)
  const [historial, setHistorial] = useState([])
  const [scopeCargado, setScopeCargado] = useState('')
  const [verHistorial, setVerHistorial] = useState(false)
  const [cargandoHistorial, setCargandoHistorial] = useState(false)
  const mensajes = chat.mensajes
  const [calificacion, setCalificacion] = useState(0)
  const [sugerirCierre, setSugerirCierre] = useState(false)
  const [notificacionesActivas, setNotificacionesActivas] = useState(false)
  const [avisoDescartado, setAvisoDescartado] = useState(leerAvisoDescartado)
  const [errorNotificaciones, setErrorNotificaciones] = useState('')
  const fin = useRef(null)
  const preparacionPush = useRef(null)

  useEffect(() => {
    if (authLoading) return
    const estado = cargarEstadoChat(storageKey, storage)
    setChat(estado.chat)
    setHistorial(estado.historial)
    setVerHistorial(false)
    setScopeCargado(storageKey)
  }, [accountId, authLoading, storageKey])

  useEffect(() => {
    if (authLoading || scopeCargado !== storageKey) return
    try {
      storage.setItem(storageKey, JSON.stringify({
        active: { ...chat, mensajes: mensajes.slice(-80) },
        history: historial.slice(-30),
      }))
    } catch (error) {
      console.error('[assistant] No se pudo guardar el historial del chat.', error)
    }
  }, [authLoading, chat, historial, mensajes, scopeCargado, storage, storageKey])

  useEffect(() => {
    const onQuoteSent = (event) => {
      const detail = event.detail || {}
      const ref = detail.id ? String(detail.id).slice(0, 8).toUpperCase() : ''
      const nombre = detail.nombre ? `${detail.nombre}, tu` : 'Tu'
      const mensaje = `${nombre} solicitud de cotización${ref ? ` (Ref. ${ref})` : ''} fue enviada correctamente y ya quedó registrada para que nuestro equipo de asesores la revise.\n\n¿Tienes alguna duda sobre las referencias, compatibilidad con tu vehículo o tiempos de entrega, o hay algo más en lo que te pueda ayudar?`
      setVerHistorial(false)
      setAbierto(true)
      setChat((current) => {
        const base = current.status === 'closed' ? chatVacio() : current
        const entry = {
          id: `quote-${Date.now()}`,
          role: 'assistant',
          content: mensaje,
          created_at: new Date().toISOString(),
        }
        return { ...base, mensajes: [...base.mensajes, entry] }
      })
    }
    window.addEventListener('carsystem:quote-sent', onQuoteSent)
    return () => window.removeEventListener('carsystem:quote-sent', onQuoteSent)
  }, [])

  useEffect(() => {
    if (!chat.id || !abierto || authLoading || scopeCargado !== storageKey) return undefined
    let active = true
    async function sincronizar() {
      try {
        const response = await apiFetch(`/api/chats/${chat.id}?token=${encodeURIComponent(chat.token)}`)
        if (response.status === 404) {
          if (active) {
            setHistorial((current) => current.filter((item) => item.id !== chat.id))
            setChat(chatVacio())
          }
          return
        }
        if (!response.ok) throw new Error(`Chat API respondió ${response.status}`)
        const data = await response.json()
        if (active) {
          setChat((current) => ({
            ...current,
            status: data.status,
            botEnabled: data.botEnabled,
            rating: data.rating,
            mensajes: combinarMensajesChat(data.mensajes, current.mensajes),
          }))
        }
      } catch (error) {
        console.error('[assistant] No se pudo actualizar la conversación.', error)
      }
    }
    sincronizar()
    const timer = window.setInterval(sincronizar, 3000)
    return () => { active = false; window.clearInterval(timer) }
  }, [authLoading, chat.id, chat.token, abierto, scopeCargado, storageKey])

  useEffect(() => {
    if (!abierto || !verHistorial || !accountId || authLoading || scopeCargado !== storageKey) return undefined
    let active = true
    async function cargarConversacionesDeCuenta() {
      try {
        const response = await apiFetch('/api/chats')
        if (response.status === 401) return
        if (!response.ok) throw new Error(`Chat API respondió ${response.status}`)
        const data = await response.json()
        if (active && Array.isArray(data.conversaciones)) {
          const idsServidor = new Set(data.conversaciones.map((c) => c.id))
          setHistorial((current) => combinarConversaciones(
            current.filter((c) => !c.id || idsServidor.has(c.id)),
            data.conversaciones,
          ))
          if (chat.id && !idsServidor.has(chat.id)) setChat(chatVacio())
        }
      } catch (error) {
        console.error('[assistant] No se pudo cargar el historial de la cuenta.', error)
      }
    }
    cargarConversacionesDeCuenta()
    return () => { active = false }
  }, [abierto, accountId, authLoading, scopeCargado, storageKey, verHistorial])

  useEffect(() => {
    if (!abierto || verHistorial) return
    requestAnimationFrame(() => fin.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }))
  }, [abierto, verHistorial, mensajes.length, cargando, cargandoHistorial])

  useEffect(() => {
    if ('Notification' in window && 'serviceWorker' in navigator && Notification.permission === 'granted') {
      prepararPush()
        .then((setup) => setNotificacionesActivas(Boolean(setup.subscription)))
        .catch((error) => console.error('[assistant] No se pudo consultar la suscripción de notificaciones.', error))
    }
    const abrirAsistente = () => setAbierto(true)
    navigator.serviceWorker?.addEventListener('message', abrirAsistente)
    const url = new URL(window.location.href)
    if (url.searchParams.get('asistente') === 'abrir') {
      setAbierto(true)
      url.searchParams.delete('asistente')
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
    }
    return () => navigator.serviceWorker?.removeEventListener('message', abrirAsistente)
  }, [])

  useEffect(() => {
    if (!chat.id || !notificacionesActivas || !('Notification' in window) || Notification.permission !== 'granted') return
    asociarSuscripcionPush(chat).catch((error) => {
      console.error('[assistant] No se pudo asociar la notificación a la conversación.', error)
      setErrorNotificaciones(error.message)
      setNotificacionesActivas(false)
    })
  }, [chat.id, chat.token, notificacionesActivas])

  useEffect(() => {
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) return
    prepararPush().catch((error) => {
      console.warn('[assistant] No se pudo preparar el servicio Push.', error)
    })
  }, [])

  async function prepararPush() {
    if (!preparacionPush.current) {
      preparacionPush.current = (async () => {
        const [registration, keyResponse] = await Promise.all([
          navigator.serviceWorker.register('/service-worker.js', { scope: '/' })
            .catch((error) => {
              throw new Error(`No se pudo registrar el Service Worker: ${error.message || error}`)
            })
            .then((registration) => navigator.serviceWorker.ready),
          apiFetch('/api/chats/push-key').catch((error) => {
            throw new Error(`No se pudo conectar con el API para obtener la clave Push: ${error.message || error}`)
          }),
        ])
        const keyData = await keyResponse.json().catch(() => ({}))
        if (!keyResponse.ok || typeof keyData.publicKey !== 'string') {
          throw new Error(keyData.error === 'notificaciones_no_configuradas'
            ? 'Las notificaciones todavía no están configuradas en el servidor.'
            : 'No se pudo preparar la notificación del navegador.')
        }
        const applicationServerKey = decodeBase64Url(keyData.publicKey)
        let subscription = await registration.pushManager.getSubscription({ scope: '/' }).catch(() => registration.pushManager.getSubscription())
        if (subscription && !compararClavesPush(subscription, applicationServerKey)) {
          // Suscripción vieja con otra clave VAPID: los avisos llegarían rechazados.
          await subscription.unsubscribe().catch(() => {})
          subscription = null
        }
        return { registration, applicationServerKey, subscription }
      })()
    }
    try {
      return await preparacionPush.current
    } catch (error) {
      preparacionPush.current = null
      throw error
    }
  }

  async function obtenerSuscripcionPush() {
    const setup = await prepararPush()
    if (!setup.subscription) {
      try {
        setup.subscription = await setup.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: setup.applicationServerKey,
        })
      } catch (error) {
        // Chrome rechaza con AbortError si quedó una suscripción incoherente: se descarta y se reintenta una vez.
        try {
          const vieja = await setup.registration.pushManager.getSubscription()
          if (vieja) await vieja.unsubscribe()
        } catch { /* se ignora: el reintento se hace sin suscripción previa */ }
        try {
          setup.subscription = await setup.registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: setup.applicationServerKey,
          })
        } catch (retryError) {
          throw new Error(`El proveedor Push del navegador rechazó la suscripción (${retryError.name || 'Error'}).`)
        }
      }
    }
    return setup.subscription
  }

  async function asociarSuscripcionPush(conversacion, subscription) {
    const pushSubscription = subscription || await obtenerSuscripcionPush()
    let response
    try {
      response = await apiFetch(`/api/chats/${conversacion.id}/push-subscription`, {
        method: 'POST',
        body: JSON.stringify({ token: conversacion.token, subscription: pushSubscription.toJSON() }),
      })
    } catch (error) {
      throw new Error(`No se pudo conectar con el API para guardar la suscripción Push: ${error.message || error}`)
    }
    const data = await response.json().catch(() => ({}))
    if (!response.ok || !data.ok) throw new Error(data.error || 'No se pudo guardar la suscripción a notificaciones.')
  }

  async function activarNotificaciones() {
    setErrorNotificaciones('')
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      setErrorNotificaciones('Este navegador no admite notificaciones web.')
      return
    }
    if (!window.isSecureContext) {
      setErrorNotificaciones('Las notificaciones requieren una conexión segura HTTPS.')
      return
    }
    try {
      const permission = Notification.permission === 'default'
        ? await Notification.requestPermission()
        : Notification.permission
      if (permission !== 'granted') {
        setErrorNotificaciones(permission === 'denied'
          ? 'Las notificaciones están bloqueadas en los ajustes del navegador.'
          : 'No se concedió permiso para mostrar notificaciones.')
        return
      }
      let subscription = await obtenerSuscripcionPush()
      let conversacion = chat
      if (!conversacion.id) {
        let response
        try {
          response = await apiFetch('/api/chats', { method: 'POST' })
        } catch (error) {
          throw new Error(`No se pudo conectar con el API para iniciar el chat: ${error.message || error}`)
        }
        if (!response.ok) throw new Error(`No se pudo preparar el chat (${response.status}).`)
        conversacion = { ...conversacion, ...await response.json(), mensajes: conversacion.mensajes }
        setChat(conversacion)
      }
      try {
        await asociarSuscripcionPush(conversacion, subscription)
      } catch (error) {
        if (error.message?.includes('suscripcion_invalida')) {
          // Suscripción con otra clave VAPID o corrupta: se renueva y se reintenta una vez.
          await subscription.unsubscribe().catch(() => {})
          preparacionPush.current = null
          subscription = await obtenerSuscripcionPush()
          await asociarSuscripcionPush(conversacion, subscription)
        } else {
          throw error
        }
      }
      setNotificacionesActivas(true)
    } catch (error) {
      console.error('[assistant] No se pudieron activar las notificaciones.', error)
      setErrorNotificaciones(error.message)
    }
  }

  async function desactivarNotificaciones() {
    setErrorNotificaciones('')
    try {
      const registration = await navigator.serviceWorker.getRegistration('/service-worker.js')
      const subscription = await registration?.pushManager?.getSubscription()
      if (subscription && chat.id) {
        const response = await apiFetch(`/api/chats/${chat.id}/push-subscription`, {
          method: 'DELETE',
          body: JSON.stringify({ token: chat.token, endpoint: subscription.endpoint }),
        })
        if (!response.ok) throw new Error('No se pudo desactivar la suscripción en el servidor.')
      }
      await subscription?.unsubscribe()
      setNotificacionesActivas(false)
    } catch (error) {
      console.error('[assistant] No se pudieron desactivar las notificaciones.', error)
      setErrorNotificaciones(error.message)
    }
  }

  async function enviar(valor = texto) {
    const pregunta = valor.trim()
    if (!pregunta || cargando || chat.status === 'closed') return
    setTexto('')
    setCargando(true)
    const idMensajeTemporal = `pending-${Date.now()}`
    const localId = chat.localId || `local-${Date.now()}`
    const mensajeTemporal = {
      id: idMensajeTemporal,
      role: 'customer',
      content: pregunta,
      created_at: new Date().toISOString(),
    }
    setChat((current) => ({ ...current, localId: current.localId || localId, mensajes: [...current.mensajes, mensajeTemporal] }))
    try {
      let actual = chat
      if (!actual.id) {
        const createResponse = await apiFetch('/api/chats', { method: 'POST' })
        if (!createResponse.ok) throw new Error(`No se pudo iniciar el chat (${createResponse.status})`)
        actual = await createResponse.json()
        setChat((current) => ({ ...current, ...actual, mensajes: current.mensajes }))
      }
      if (notificacionesActivas && Notification.permission === 'granted') {
        await asociarSuscripcionPush(actual)
      }
      const response = await apiFetch(`/api/chats/${actual.id}/message`, {
        method: 'POST',
        body: JSON.stringify({ token: actual.token, texto: pregunta }),
      })
      if (!response.ok) throw new Error(`Chat API respondió ${response.status}`)
      const data = await response.json()
      if (typeof data.text === 'string' && data.solicitud) {
        const { solicitud } = data
        if (origenSolicitud === 'specific_part') quote.marcarOrigenPiezaEspecifica()
        else quote.marcarOrigenAsistente()
        quote.datosSet({ nombre: solicitud.nombre, tipo: solicitud.tipo === 'workshop' ? 'taller' : 'particular', marca: solicitud.marca, linea: solicitud.linea, anio: solicitud.anio, placa: solicitud.placa, telefono: solicitud.telefono, correo: solicitud.correo, notas: solicitud.pieza, consentimiento: false })
        for (const sku of solicitud.skus) quote.agregar(sku)
      }
      setChat((current) => ({
        ...current,
        id: actual.id,
        token: actual.token,
        status: data.status || current.status,
        botEnabled: data.botEnabled ?? current.botEnabled,
        mensajes: agregarRespuestaChat(current.mensajes, data.text, Boolean(data.solicitud)),
      }))
      setSugerirCierre(Boolean(data.closeSuggestion))
    } catch (error) {
      console.error('[assistant]', error)
      const respuestaFAQ = respuestaFAQPublica(pregunta)
      setChat((current) => ({
        ...current,
        mensajes: [...current.mensajes, {
          id: `error-${Date.now()}`,
          role: 'assistant',
          content: respuestaFAQ || respuestaSinConexion(esSolicitudDeAsesor(pregunta)),
        }],
      }))
    } finally {
      setCargando(false)
    }
  }

  async function finalizar() {
    if (!chat.id) return
    try {
      const response = await apiFetch(`/api/chats/${chat.id}/end`, {
        method: 'POST',
        body: JSON.stringify({ token: chat.token }),
      })
      if (!response.ok) throw new Error(`No se pudo finalizar el chat (${response.status})`)
      setChat((current) => ({ ...current, status: 'closed', botEnabled: false }))
    } catch (error) {
      console.error('[assistant] No se pudo finalizar la conversación.', error)
    }
  }

  async function calificar() {
    if (!chat.id || !calificacion) return
    try {
      const response = await apiFetch(`/api/chats/${chat.id}/rating`, {
        method: 'POST',
        body: JSON.stringify({ token: chat.token, rating: calificacion }),
      })
      if (!response.ok) throw new Error(`No se pudo guardar la calificación (${response.status})`)
      setChat((current) => ({ ...current, rating: calificacion }))
    } catch (error) {
      console.error('[assistant] No se pudo guardar la calificación.', error)
    }
  }

  function nuevaConversacion() {
    if (chat.id || chat.localId) setHistorial((current) => combinarConversaciones(current, [chat]))
    setChat(chatVacio())
    setSugerirCierre(false)
    setCalificacion(0)
    setVerHistorial(false)
  }

  function mostrarHistorial() {
    if (chat.id || chat.localId) setHistorial((current) => combinarConversaciones(current, [chat]))
    setVerHistorial(true)
  }

  async function abrirConversacion(conversacion) {
    const seleccionada = normalizarChat(conversacion)
    const claveSeleccionada = seleccionada.id || seleccionada.localId
    if (claveSeleccionada !== (chat.id || chat.localId) && (chat.id || chat.localId)) {
      setHistorial((current) => combinarConversaciones(current, [chat]))
    }
    setHistorial((current) => current.filter((item) => (item.id || item.localId) !== claveSeleccionada))
    setChat(seleccionada)
    setVerHistorial(false)
    setSugerirCierre(false)
    setCalificacion(0)
    if (!seleccionada.id) return
    setCargandoHistorial(true)
    try {
      const response = await apiFetch(`/api/chats/${seleccionada.id}?token=${encodeURIComponent(seleccionada.token)}`)
      if (response.status === 404) {
        setHistorial((current) => current.filter((item) => item.id !== seleccionada.id))
        setChat(chatVacio())
        return
      }
      if (!response.ok) throw new Error(`Chat API respondió ${response.status}`)
      const data = await response.json()
      setChat((current) => current.id === seleccionada.id
        ? { ...current, ...data, token: seleccionada.token, mensajes: combinarMensajesChat(data.mensajes, current.mensajes) }
        : current)
    } catch (error) {
      console.error('[assistant] No se pudo recuperar la conversación.', error)
    } finally {
      setCargandoHistorial(false)
    }
  }

  if (authLoading || scopeCargado !== storageKey) return null

  return (
    <aside className="fixed bottom-4 right-4 z-50 flex flex-col items-end gap-3 print:hidden">
      {abierto && (
        <section className="w-[min(92vw,380px)] h-[min(70vh,560px)] flex flex-col overflow-hidden rounded-xl border border-line bg-white shadow-xl" aria-label="Asistente virtual de CarSystem">
          <header className="flex items-center gap-3 bg-navy px-4 py-3 text-white">
            <img src="/logo.png" alt="" className="size-9 rounded-full bg-white object-contain p-1" />
            <div className="grow">
              <p className="font-semibold">Asistente CarSystem</p>
              <p className="text-xs text-white/80">Repuestos, pedidos bajo pedido y cotizaciones</p>
            </div>
            {accountId && <button type="button" className="btn btn-sm btn-ghost-light !px-2" onClick={mostrarHistorial} aria-label="Ver conversaciones anteriores">
              <History size={17} aria-hidden="true" />
            </button>}
            {mensajes.length > 0 && !verHistorial && (
              <button type="button" className="btn btn-sm btn-ghost-light !px-2" onClick={nuevaConversacion} disabled={cargando} aria-label="Iniciar nueva conversación">
                <MessageCircle size={17} aria-hidden="true" />
              </button>
            )}
            <button type="button" className="btn btn-sm btn-ghost-light !px-2" onClick={() => setAbierto(false)} aria-label="Cerrar asistente">
              <X size={18} aria-hidden="true" />
            </button>
          </header>

          {!verHistorial && !notificacionesActivas && 'Notification' in window && !avisoDescartado && (
            <div className="flex items-center justify-between gap-3 border-b border-line bg-white px-3 py-2">
              <p className="text-xs text-muted">Recibe avisos del asistente aún cuando salgas de la página</p>
              <div className="flex shrink-0 items-center gap-1">
                <button type="button" className="btn btn-sm btn-line whitespace-nowrap" onClick={activarNotificaciones}>Activar avisos</button>
                <button type="button" className="rounded p-1 text-muted hover:bg-slate-100" onClick={() => { setAvisoDescartado(true); try { window.localStorage.setItem(CLAVE_AVISO_PUSH, '1') } catch { /* almacenamiento no disponible */ } }} aria-label="No mostrar esta sugerencia de nuevo">
                  <X size={15} aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
          {!verHistorial && notificacionesActivas && 'Notification' in window && <div className="flex items-center justify-between gap-3 border-b border-line bg-white px-3 py-2">
            <p className="text-xs text-muted">Avisos activos en este navegador</p>
            <button type="button" className="btn btn-sm btn-line whitespace-nowrap" onClick={desactivarNotificaciones}>Desactivar</button>
          </div>}
          {errorNotificaciones && !verHistorial && <p className="border-b border-line bg-amber-50 px-3 py-2 text-xs text-amber-900" role="alert">{errorNotificaciones}</p>}

          {verHistorial ? (
            <div className="grow overflow-y-auto space-y-2 bg-[#e8edf1] px-3 py-4" aria-label="Conversaciones anteriores">
              <button type="button" className="btn btn-sm btn-line mb-2" onClick={() => setVerHistorial(false)}>
                <ArrowLeft size={16} aria-hidden="true" /> Volver al chat
              </button>
              {historial.length === 0 ? (
                <p className="rounded-lg bg-white p-3 text-sm text-muted">Aún no tienes conversaciones anteriores.</p>
              ) : historial.map((conversacion) => {
                const primerMensaje = conversacion.mensajes.find((mensaje) => mensaje.role === 'customer')
                const titulo = primerMensaje?.content || conversacion.customerName || 'Conversación'
                return (
                  <button
                    key={conversacion.id}
                    type="button"
                    className="w-full rounded-lg bg-white p-3 text-left transition hover:bg-slate-50"
                    onClick={() => abrirConversacion(conversacion)}
                  >
                    <span className="block truncate text-sm font-semibold">{titulo}</span>
                    <span className="mt-1 flex justify-between gap-2 text-xs text-muted">
                      <span>{conversacion.status === 'closed' ? 'Finalizada' : 'En curso'}</span>
                      <span>{formatearFecha(conversacion.updatedAt || ultimoMensaje(conversacion)?.created_at)}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="grow overflow-y-auto space-y-3 bg-[#e8edf1] px-3 py-4" role="log" aria-live="polite" aria-label="Conversación con el asistente">
              <Burbuja texto={SALUDO} />
              {chat.status === 'waiting_advisor' && <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status">Ya avisé al equipo. Un asesor podrá continuar esta conversación por aquí.</p>}
              {chat.status === 'assigned' && <p className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-sm text-teal-900" role="status">Un asesor está atendiendo esta conversación.</p>}
              {mensajes.map((m) => <Burbuja key={m.id} cliente={m.role === 'customer' || m.role === 'user'} etiqueta={m.role === 'advisor' ? 'Asesor CarSystem' : ''} texto={m.content} formularioCotizacion={m.formularioCotizacion} onContinuar={() => setAbierto(false)} />)}
              {cargandoHistorial && <Burbuja texto="Cargando conversación…" />}
              {cargando && <Burbuja escribiendo />}
              <div ref={fin} />
            </div>
          )}

          {!authLoading && !user && !verHistorial && <p className="border-t border-line bg-paper px-3 py-2 text-xs text-muted">
            Inicia sesión o crea una cuenta para conservar el historial entre sesiones. Este chat de invitado dura solo en esta pestaña.
          </p>}

          {mensajes.length === 0 && !chat.id && !verHistorial && (
            <div className="flex flex-wrap gap-2 border-t border-line bg-white px-3 py-2" aria-label="Preguntas sugeridas">
              {SUGERENCIAS.map((s) => (
                <button key={s.texto} type="button" className="chip chip-info cursor-pointer !px-2.5 !py-1.5 hover:bg-teal hover:text-white" onClick={() => enviar(s.mensaje)}>
                  {s.texto}
                </button>
              ))}
            </div>
          )}

          {!verHistorial && sugerirCierre && chat.status !== 'closed' && <div className="border-t border-line bg-white p-3 text-center text-sm">
            <p>¿Quedó resuelta tu consulta?</p><button type="button" className="btn btn-sm btn-line mt-2" onClick={finalizar}>Sí, finalizar chat</button>
          </div>}
          {!verHistorial && chat.status === 'closed' ? (
            <div className="border-t border-line bg-white p-3 text-center">
              {chat.rating ? <p className="text-sm">Gracias por calificar la atención.</p> : <div>
                <p className="text-sm">La conversación finalizó. ¿Cómo estuvo la atención?</p>
                <div className="my-2 flex justify-center gap-1">{[1, 2, 3, 4, 5].map((value) => <button key={value} type="button" aria-label={`${value} estrellas`} onClick={() => setCalificacion(value)} className={value <= calificacion ? 'text-amber-500' : 'text-muted'}><Star size={21} fill="currentColor" /></button>)}</div>
                <button type="button" className="btn btn-sm btn-dark" onClick={calificar} disabled={!calificacion}>Enviar calificación</button>
              </div>}
            </div>
          ) : !verHistorial ? (
            <form className="flex items-center gap-2 border-t border-line bg-white p-3" onSubmit={(event) => { event.preventDefault(); enviar() }}>
              <label htmlFor="assistant-message" className="sr-only">Escribe una pregunta</label>
              <input id="assistant-message" className="input" placeholder="Escribe una pregunta…" value={texto} onChange={(event) => setTexto(event.target.value)} autoComplete="off" maxLength={600} />
              <button type="submit" className="btn btn-dark !px-3" disabled={!texto.trim() || cargando || cargandoHistorial} aria-label="Enviar mensaje">
                <Send size={18} aria-hidden="true" />
              </button>
            </form>
          ) : null}
        </section>
      )}
      <button type="button" className="btn btn-dark min-h-12 rounded-full px-5 shadow-lg" aria-expanded={abierto} onClick={() => setAbierto((value) => !value)}>
        {abierto ? <X size={19} aria-hidden="true" /> : <MessageCircle size={19} aria-hidden="true" />}
        <span>{abierto ? 'Cerrar' : '¿Te ayudamos?'}</span>
      </button>
    </aside>
  )
}

function combinarConversaciones(actuales, nuevas) {
  const conversaciones = new Map(actuales.map((conversation) => [conversation.id || conversation.localId, conversation]))
  for (const conversation of nuevas) {
    const key = conversation?.id || conversation?.localId
    if (!key) continue
    const anterior = conversaciones.get(key)
    conversaciones.set(key, {
      ...anterior,
      ...conversation,
      token: conversation.token || anterior?.token || '',
      mensajes: conversation.mensajes?.length ? conversation.mensajes : anterior?.mensajes || [],
    })
  }
  return [...conversaciones.values()]
    .sort((a, b) => Date.parse(b.updatedAt || ultimoMensaje(b)?.created_at || '') - Date.parse(a.updatedAt || ultimoMensaje(a)?.created_at || ''))
    .slice(0, 30)
}

function ultimoMensaje(conversacion) {
  return conversacion.mensajes[conversacion.mensajes.length - 1]
}

function formatearFecha(fecha) {
  if (!fecha) return ''
  const date = new Date(fecha)
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('es-CO', { dateStyle: 'short' }).format(date)
}

function Burbuja({ cliente = false, etiqueta = '', texto, escribiendo = false, formularioCotizacion = false, onContinuar }) {
  if (!texto && !escribiendo) return null
  return (
    <div className={`chat-message-entry flex flex-col ${cliente ? 'items-end' : 'items-start'}`}>
      <p className={`max-w-[88%] whitespace-pre-wrap rounded-lg px-3.5 py-2 text-sm ${cliente ? 'rounded-tr-none bg-[#cdeaf2]' : 'rounded-tl-none bg-white'}`}>
        {etiqueta && <span className="mb-1 block text-[10px] font-semibold uppercase text-muted">{etiqueta}</span>}
        {escribiendo ? <span className="inline-flex items-center gap-1" aria-label="El asistente está escribiendo">
          <span className="dot" /><span className="dot" /><span className="dot" />
        </span> : texto}
      </p>
      {formularioCotizacion && <Link to="/cotizacion" onClick={onContinuar} className="btn btn-sm btn-dark mt-2 max-w-[88%] whitespace-normal text-center">Continuar y enviar cotización</Link>}
    </div>
  )
}
