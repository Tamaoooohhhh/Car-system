import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, LogOut, MessageSquare, PackagePlus, Pencil, ReceiptText, RefreshCw, Search, Send, Trash2, X } from 'lucide-react'
import { ConfirmarModal, IconoCategoria, urlsImagenes } from '../components/ui.jsx'
import DashboardAnalytics from '../components/DashboardAnalytics.jsx'
import DashboardCampaigns from '../components/DashboardCampaigns.jsx'
import AdvisorAssistantPanel from '../components/AdvisorAssistantPanel.jsx'
import { cop, ESTADOS_PEDIDO, traducirMetodoPago } from '../lib/format.js'
import { apiFetch, clearAuthToken } from '../lib/api.js'

async function api(path, options = {}) {
  const response = await apiFetch(path, options)
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const err = new Error(data.error || `El servidor respondió ${response.status}`)
    err.detalle = data.detalle || ''
    err.status = data.status || response.status
    throw err
  }
  return data
}

function fecha(value) {
  return value ? new Date(value).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' }) : '—'
}

function fechaMensaje(value) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function claveDia(date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

function etiquetaDia(date) {
  const hoy = new Date()
  const diasDesdeHoy = Math.round(
    (Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()) -
      Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())) /
      86400000,
  )

  if (diasDesdeHoy === 0) return 'Hoy'
  if (diasDesdeHoy === 1) return 'Ayer'

  const opciones = diasDesdeHoy > 1 && diasDesdeHoy < 7
    ? { weekday: 'long' }
    : { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
  const etiqueta = new Intl.DateTimeFormat('es-CO', opciones).format(date)
  return etiqueta.charAt(0).toLocaleUpperCase('es-CO') + etiqueta.slice(1)
}

function horaMensaje(date) {
  return date.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })
}

const estadoChat = {
  open: 'Con asistente',
  waiting_advisor: 'Requiere asesor',
  assigned: 'En atención',
  closed: 'Finalizado',
}
const PRODUCTO_VACIO = {
  sku: '',
  producto: '',
  categoria: '',
  precioCop: '',
  marca: '',
  referencia: '',
  compatibilidad: '',
  especificacion: '',
  garantiaMeses: '',
  proveedor: '',
  imagenUrl: '',
}

// Acepta una o varias URLs (separadas por | o saltos de línea) del bucket público R2 u otro https.
function limpiarImagenes(valor) {
  return String(valor || '')
    .split(/[\|\n]+/)
    .map((parte) => parte.trim())
    .filter(Boolean)
    .slice(0, 3)
    .join('|')
}

export default function DashboardAsesores() {
  const navigate = useNavigate()
  const [seccion, setSeccion] = useState('resumen')
  const [resumen, setResumen] = useState(null)
  const [pedidos, setPedidos] = useState([])
  const [cotizaciones, setCotizaciones] = useState([])
  const [cotizacionRefResaltada, setCotizacionRefResaltada] = useState('')
  const [gastos, setGastos] = useState([])
  const [categorias, setCategorias] = useState([])
  const [chats, setChats] = useState([])
  const [chatId, setChatId] = useState('')
  const [mensajes, setMensajes] = useState([])
  const [customerTyping, setCustomerTyping] = useState(false)
  const [respuesta, setRespuesta] = useState('')
  const chatScrollRef = useRef(null)
  const advisorTypingRef = useRef(0)
  const [gasto, setGasto] = useState({ categoria: 'other', descripcion: '', monto: '', fecha: new Date().toISOString().slice(0, 10) })
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [autenticando, setAutenticando] = useState(true)
  const [autenticado, setAutenticado] = useState(false)
  const [productos, setProductos] = useState([])
  const [productoForm, setProductoForm] = useState(PRODUCTO_VACIO)
  const [productoEditSku, setProductoEditSku] = useState('')
  const [cargandoProductos, setCargandoProductos] = useState(false)
  const [campanas, setCampanas] = useState([])
  const [cargandoCampanas, setCargandoCampanas] = useState(false)
  const [recordatoriosActivos, setRecordatoriosActivos] = useState(false)
  const [errorRecordatorios, setErrorRecordatorios] = useState('')
  const [busquedaPedidos, setBusquedaPedidos] = useState('')
  const [filtroEstadoPedido, setFiltroEstadoPedido] = useState('')
  const [pedidoComprobante, setPedidoComprobante] = useState(null)
  const [asesoresOnline, setAsesoresOnline] = useState(false)
  const [confirmarBorrado, setConfirmarBorrado] = useState(null)

  useEffect(() => {
    let active = true
    api('/api/auth/session').then((session) => {
      if (!active) return
      if (!session.autenticado || session.role !== 'admin') {
        navigate('/ingresar?error=sesion', { replace: true })
        return
      }
      setAutenticado(true)
      setAutenticando(false)
    }).catch((e) => {
      if (active) {
        setError(e.message)
        navigate('/ingresar?error=sesion', { replace: true })
      }
    })
    return () => { active = false }
  }, [navigate])

  const cargar = useCallback(async () => {
    try {
      const [summary, orderData, quoteData, expenseData, chatData, reminderData, disponibilidadData] = await Promise.all([
        api('/api/dashboard/resumen'),
        api('/api/dashboard/pedidos'),
        api('/api/dashboard/cotizaciones'),
        api('/api/dashboard/gastos'),
        api('/api/dashboard/chats'),
        api('/api/dashboard/recordatorios'),
        api('/api/dashboard/asesores/disponibilidad').catch(() => ({ online: false })),
      ])
      setResumen(summary)
      setPedidos(orderData.pedidos)
      setCotizaciones(quoteData.cotizaciones)
      setGastos(expenseData.gastos)
      setCategorias(expenseData.categorias)
      setChats(chatData.chats)
      setRecordatoriosActivos(reminderData.enabled)
      setAsesoresOnline(Boolean(disponibilidadData?.online))
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }, [])

  useEffect(() => {
    if (!autenticado) return undefined
    cargar()
    const timer = window.setInterval(cargar, 5000)
    return () => window.clearInterval(timer)
  }, [autenticado, cargar])

  const cargarMensajes = useCallback(async () => {
    if (!chatId) {
      setMensajes([])
      setCustomerTyping(false)
      return
    }
    try {
      const data = await api(`/api/dashboard/chats/${chatId}`)
      setMensajes(data.mensajes)
      setCustomerTyping(Boolean(data.customerTyping))
    } catch (e) {
      setError(e.message)
    }
  }, [chatId])

  const cargarProductos = useCallback(async () => {
    setCargandoProductos(true)
    try {
      const data = await api('/api/dashboard/productos')
      setProductos(data.productos)
      setError('')
    } catch (e) {
      setError(e.message)
    } finally {
      setCargandoProductos(false)
    }
  }, [])

  useEffect(() => {
    cargarMensajes()
    if (!chatId) return undefined
    const timer = window.setInterval(cargarMensajes, 3000)
    return () => window.clearInterval(timer)
  }, [cargarMensajes, chatId])

  useEffect(() => {
    if (seccion !== 'chats' || !chatId) return
    const el = chatScrollRef.current
    if (!el) return
    requestAnimationFrame(() => {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
    })
  }, [seccion, chatId, mensajes.length, customerTyping])

  const cargarCampanas = useCallback(async () => {
    setCargandoCampanas(true)
    try {
      const data = await api('/api/dashboard/campanas')
      setCampanas(data.campanas || [])
      setError('')
    } catch (e) {
      setError(e.message)
    } finally {
      setCargandoCampanas(false)
    }
  }, [])

  useEffect(() => {
    if (autenticado && seccion === 'chats') {
      api('/api/dashboard/asesores/disponibilidad').then((data) => setAsesoresOnline(Boolean(data.online))).catch(() => {})
    }
    if (autenticado && seccion === 'productos') cargarProductos()
    if (autenticado && seccion === 'campanas') cargarCampanas()
  }, [autenticado, seccion, cargarProductos, cargarCampanas])

  async function salir() {
    try {
      await api('/api/auth/logout', { method: 'POST' })
      clearAuthToken()
      window.location.assign('/ingresar')
    } catch (e) {
      setError(e.message)
    }
  }

  async function accionChat(action, body) {
    if (!chatId) return
    setGuardando(true)
    if (action === 'reply') advisorTypingRef.current = 0
    try {
      await api(`/api/dashboard/chats/${chatId}/${action}`, {
        method: 'POST',
        ...(body ? { body: JSON.stringify(body) } : {}),
      })
      setRespuesta('')
      await Promise.all([cargar(), cargarMensajes()])
    } catch (e) {
      setError(e.message)
    } finally {
      setGuardando(false)
    }
  }

  function notificarEscribiendoAsesor(valor) {
    setRespuesta(valor)
    if (!chatId) return
    const ahora = Date.now()
    if (!valor.trim()) {
      advisorTypingRef.current = 0
      apiFetch(`/api/dashboard/chats/${chatId}/typing`, {
        method: 'POST',
        body: JSON.stringify({ typing: false }),
      }).catch(() => {})
      return
    }
    if (ahora - advisorTypingRef.current < 2500) return
    advisorTypingRef.current = ahora
    apiFetch(`/api/dashboard/chats/${chatId}/typing`, {
      method: 'POST',
      body: JSON.stringify({ typing: true }),
    }).catch(() => {})
  }

  async function cambiarDisponibilidad(online) {
    setGuardando(true)
    try {
      const data = await api('/api/dashboard/asesores/disponibilidad', {
        method: 'POST',
        body: JSON.stringify({ online }),
      })
      setAsesoresOnline(Boolean(data.online))
      setError('')
    } catch (e) {
      setError(e.message)
    } finally {
      setGuardando(false)
    }
  }

  async function guardarGasto(event) {
    event.preventDefault()
    setGuardando(true)
    try {
      await api('/api/dashboard/gastos', { method: 'POST', body: JSON.stringify({ ...gasto, monto: Number(gasto.monto) }) })
      setGasto((current) => ({ ...current, descripcion: '', monto: '' }))
      await cargar()
    } catch (e) {
      setError(e.message)
    } finally {
      setGuardando(false)
    }
  }

  async function guardarProducto(event) {
    event.preventDefault()
    setGuardando(true)
    setError('')
    const body = {
      ...productoForm,
      precioCop: Number(productoForm.precioCop),
      garantiaMeses: Number(productoForm.garantiaMeses),
      imagenUrl: limpiarImagenes(productoForm.imagenUrl),
    }
    try {
      const path = productoEditSku
        ? `/api/dashboard/productos/${encodeURIComponent(productoEditSku)}`
        : '/api/dashboard/productos'
      await api(path, {
        method: productoEditSku ? 'PUT' : 'POST',
        body: JSON.stringify(body),
      })
      setProductoForm({ ...PRODUCTO_VACIO })
      setProductoEditSku('')
      await cargarProductos()
    } catch (e) {
      const messages = {
        sku_duplicado: 'Ese SKU ya existe en la pestaña productos.',
        producto_invalido: 'Revisa los campos obligatorios y los valores numéricos.',
        producto_no_encontrado: 'No encontramos ese producto en Google Sheets.',
        google_sheets_no_configurado: 'Google Sheets no está configurado en este entorno.',
        catalogo_no_disponible: 'No se pudo leer productos desde Google Sheets.',
        google_sheets_sin_permisos: 'La cuenta de servicio de Google no tiene permiso de edición en la hoja (compártela como Editor).',
        google_sheets_encabezados_invalidos: 'Los encabezados de la pestaña productos en Google Sheets no coinciden con el formato esperado.',
        producto_no_guardado: 'Google Sheets rechazó el cambio; no se modificó el catálogo de la tienda.',
      }
      const base = messages[e.message] || e.message
      setError(e.message === 'producto_no_guardado' && e.detalle ? `${base} (${e.detalle})` : base)
    } finally {
      setGuardando(false)
    }
  }

  function editarProducto(producto) {
    setProductoEditSku(producto.sku)
    setProductoForm({
      ...PRODUCTO_VACIO,
      ...producto,
      precioCop: String(producto.precioCop ?? ''),
      garantiaMeses: String(producto.garantiaMeses ?? ''),
    })
  }

  async function cambiarRecordatoriosActivos(enabled) {
    setGuardando(true)
    setErrorRecordatorios('')
    try {
      const data = await api('/api/dashboard/recordatorios', {
        method: 'POST',
        body: JSON.stringify({ enabled }),
      })
      setRecordatoriosActivos(data.enabled)
    } catch (e) {
      setErrorRecordatorios(e.message)
    } finally {
      setGuardando(false)
    }
  }

  async function guardarCampana(form, editId) {
    const payload = {
      ...form,
      inversionCop: Number(form.inversionCop || 0),
      publicaciones: Number(form.publicaciones || 0),
      alcance: Number(form.alcance || 0),
      interacciones: Number(form.interacciones || 0),
      clics: Number(form.clics || 0),
      mensajes: Number(form.mensajes || 0),
      contactos: Number(form.contactos || 0),
      cotizaciones: Number(form.cotizaciones || 0),
      ventas: Number(form.ventas || 0),
      valorVentasCop: Number(form.valorVentasCop || 0),
    }
    const path = editId ? `/api/dashboard/campanas/${encodeURIComponent(editId)}` : '/api/dashboard/campanas'
    await api(path, { method: editId ? 'PUT' : 'POST', body: JSON.stringify(payload) })
    await cargarCampanas()
  }

  async function borrarRegistro(tipo, id, etiqueta) {
    setGuardando(true)
    setError('')
    try {
      await api(`/api/dashboard/${tipo}/${encodeURIComponent(id)}`, { method: 'DELETE' })
      if (tipo === 'chats' && chatId === id) {
        setChatId('')
        setMensajes([])
      }
      await cargar()
    } catch (e) {
      setError(e.message)
    } finally {
      setGuardando(false)
    }
  }

  function pedirConfirmarBorrado(tipo, id, etiqueta) {
    setConfirmarBorrado({ tipo, id, etiqueta })
  }

  const chatSeleccionado = chats.find((chat) => chat.id === chatId)
  const chatsPendientes = chats.filter((chat) => chat.status === 'waiting_advisor').length
  const cotizacionesPendientes = cotizaciones.filter((request) => request.status === 'received' || request.status === 'in_review').length
  const nav = [
    ['resumen', 'Resumen'],
    ['copiloto', 'Copiloto IA'],
    ['campanas', 'Campañas'],
    ['pedidos', 'Ventas y pedidos'],
    ['cotizaciones', 'Cotizaciones'],
    ['recordatorios', 'Recordatorios'],
    ['gastos', 'Gastos'],
    ['productos', 'Productos'],
    ['chats', 'Chats'],
  ]

  if (autenticando) return <main className="grid min-h-screen place-items-center bg-paper p-6"><p role="status">Verificando acceso…</p></main>

  return (
    <main className="min-h-screen bg-paper">
      <header className="sticky top-0 z-20 border-b border-line bg-white">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4">
          <Link to="/" className="btn btn-sm btn-line"><ArrowLeft size={15} aria-hidden="true" /> Sitio</Link>
          <h1 className="font-display text-lg font-bold">Dashboard de asesores</h1>
          <button type="button" className="btn btn-sm btn-line ml-auto" onClick={salir}><LogOut size={15} /> Salir</button>
        </div>
      </header>
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 lg:grid-cols-[210px_1fr]">
        <nav className="flex gap-2 overflow-auto lg:flex-col" aria-label="Secciones del dashboard">
          {nav.map(([key, label]) => (
            <button key={key} type="button" className={`flex items-center justify-between gap-3 rounded-lg px-4 py-3 text-left text-sm font-semibold ${seccion === key ? 'bg-navy text-white' : 'bg-white text-ink'}`} onClick={() => setSeccion(key)}>
              <span>{label}</span>
              {key === 'chats' && chatsPendientes > 0 && <span className="chip chip-bad" aria-label={`${chatsPendientes} chats requieren asesor`}>{chatsPendientes}</span>}
              {key === 'cotizaciones' && cotizacionesPendientes > 0 && <span className="chip chip-bad" aria-label={`${cotizacionesPendientes} cotizaciones pendientes`}>{cotizacionesPendientes}</span>}
            </button>
          ))}
        </nav>
        <section className="min-w-0">
          {error && <p className="mb-4 rounded-lg bg-bad-tint px-4 py-3 text-sm text-bad" role="alert">{error}</p>}
          <ConfirmarModal
            abierto={Boolean(confirmarBorrado)}
            titulo="Borrar registro"
            mensaje={confirmarBorrado ? `¿Seguro que deseas borrar ${confirmarBorrado.etiqueta}? Esta acción no se puede deshacer.` : ''}
            textoConfirmar="Sí, borrar"
            peligroso
            onConfirmar={() => {
              const { tipo, id, etiqueta } = confirmarBorrado || {}
              setConfirmarBorrado(null)
              if (tipo && id) borrarRegistro(tipo, id, etiqueta)
            }}
            onCancelar={() => setConfirmarBorrado(null)}
          />
          {seccion === 'resumen' && (
            <DashboardAnalytics resumen={resumen} onIrA={setSeccion} />
          )}
          {seccion === 'copiloto' && (
            <AdvisorAssistantPanel />
          )}
          {seccion === 'campanas' && (
            <DashboardCampaigns
              campanas={campanas}
              cargando={cargandoCampanas}
              onRecargar={cargarCampanas}
              onGuardar={guardarCampana}
            />
          )}
          {seccion === 'pedidos' && (() => {
            const q = busquedaPedidos.trim().toLowerCase()
            const pedidosFiltrados = pedidos.filter((pedido) => {
              if (filtroEstadoPedido && pedido.status !== filtroEstadoPedido) return false
              if (!q) return true
              const texto = [
                pedido.id,
                pedido.full_name,
                pedido.email,
                pedido.phone,
                pedido.city,
                pedido.bold_transaction_id,
                ...pedido.items.map((item) => `${item.sku} ${item.name}`),
              ].filter(Boolean).join(' ').toLowerCase()
              return texto.includes(q)
            })
            const hayFiltro = Boolean(q || filtroEstadoPedido)
            return (
            <>
              <div className="flex flex-wrap items-end justify-between gap-4">
                <h2 className="text-2xl">Ventas y pedidos</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" />
                    <input
                      type="search"
                      className="input !min-h-9 !py-1 pl-9 w-64 sm:w-72"
                      placeholder="Buscar cliente, pedido o ID Bold…"
                      aria-label="Buscar ventas y pedidos"
                      value={busquedaPedidos}
                      onChange={(e) => setBusquedaPedidos(e.target.value)}
                    />
                  </div>
                  <select
                    className="input !min-h-9 !py-1 w-auto"
                    aria-label="Filtrar por estado"
                    value={filtroEstadoPedido}
                    onChange={(e) => setFiltroEstadoPedido(e.target.value)}
                  >
                    <option value="">Todos los estados</option>
                    {ESTADOS_PEDIDO.map((est) => <option key={est.value} value={est.value}>{est.label}</option>)}
                  </select>
                  {hayFiltro && (
                    <button
                      type="button"
                      className="btn btn-sm btn-line"
                      onClick={() => { setBusquedaPedidos(''); setFiltroEstadoPedido('') }}
                    >
                      Limpiar
                    </button>
                  )}
                </div>
              </div>
              {hayFiltro && (
                <p className="mt-2 text-xs text-muted">
                  Mostrando {pedidosFiltrados.length} de {pedidos.length} pedidos.
                </p>
              )}
              <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-white">
                <table className="w-full text-left text-sm">
                  <thead className="bg-paper"><tr>{['Pedido', 'Cliente', 'Fecha', 'Estado', 'Artículos', 'Total', 'Acción'].map((head) => <th key={head} className="p-3">{head}</th>)}</tr></thead>
                  <tbody>
                    {pedidosFiltrados.map((pedido) => <tr key={pedido.id} className="border-t border-line align-top">
                      <td className="p-3">
                        <span className="font-mono text-xs font-semibold">CS-{pedido.id.slice(0, 8).toUpperCase()}</span>
                        {pedido.bold_transaction_id && <span className="block font-mono text-[11px] text-muted">{pedido.bold_transaction_id}</span>}
                      </td>
                      <td className="p-3">{pedido.full_name}<span className="block text-xs text-muted">{pedido.email}</span></td>
                      <td className="p-3 whitespace-nowrap">{fecha(pedido.created_at)}</td>
                      <td className="p-3"><select className="input !min-h-9 !py-1" value={pedido.status} aria-label={`Estado del pedido ${pedido.id.slice(0, 8)}`} onChange={async (event) => {
                        try {
                          await api('/api/dashboard/pedidos/estado', { method: 'POST', body: JSON.stringify({ id: pedido.id, estado: event.target.value }) })
                          await cargar()
                        } catch (e) { setError(e.message) }
                      }}>
                        {ESTADOS_PEDIDO.map((est) => <option key={est.value} value={est.value}>{est.label}</option>)}
                      </select></td>
                      <td className="p-3">{pedido.items.map((item) => `${item.quantity} × ${item.name}`).join(', ')}</td>
                      <td className="p-3 whitespace-nowrap font-medium num">{cop(pedido.total_cop)}</td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-1.5">
                          <button type="button" className="btn btn-sm btn-line" onClick={() => setPedidoComprobante(pedido)} aria-label={`Ver comprobante del pedido ${pedido.id.slice(0, 8)}`}>
                            <ReceiptText size={14} aria-hidden="true" /> Comprobante
                          </button>
                          <button type="button" className="btn btn-sm btn-line text-bad hover:bg-bad-tint" disabled={guardando} onClick={() => pedirConfirmarBorrado('pedidos', pedido.id, `el pedido ${pedido.id.slice(0, 8)}`)} aria-label={`Borrar pedido ${pedido.id.slice(0, 8)}`}>
                            <Trash2 size={14} aria-hidden="true" /> Borrar
                          </button>
                        </div>
                      </td>
                    </tr>)}
                    {!pedidosFiltrados.length && <tr><td className="p-5 text-muted" colSpan="7">{hayFiltro ? 'No hay pedidos que coincidan con la búsqueda.' : 'Todavía no hay compras registradas.'}</td></tr>}
                  </tbody>
                </table>
              </div>

              {pedidoComprobante && (
                <div className="fixed inset-0 z-50 grid place-items-center bg-navy/40 p-4" role="dialog" aria-modal="true" aria-labelledby="modal-comprobante-titulo">
                  <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl border border-navy bg-white">
                    <div className="flex items-center justify-between gap-4 border-b border-line bg-paper px-5 py-3.5">
                      <div>
                        <h3 id="modal-comprobante-titulo" className="text-base font-bold text-navy mono">
                          Comprobante CS-{pedidoComprobante.id.slice(0, 8).toUpperCase()}
                        </h3>
                        <p className="text-xs text-muted">{fecha(pedidoComprobante.created_at)}</p>
                      </div>
                      <button type="button" className="rounded-md p-1.5 text-muted hover:bg-white hover:text-navy" onClick={() => setPedidoComprobante(null)} aria-label="Cerrar comprobante">
                        <X size={18} aria-hidden="true" />
                      </button>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-4 border-b border-line px-5 py-3.5 text-sm">
                      <div>
                        <p className="text-xs font-semibold text-muted">Cliente</p>
                        <p className="mt-0.5 font-semibold text-navy">{pedidoComprobante.full_name}</p>
                        <p className="text-xs text-muted">{pedidoComprobante.email}{pedidoComprobante.phone ? ` · ${pedidoComprobante.phone}` : ''}</p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-muted">Entrega</p>
                        <p className="mt-0.5 font-semibold text-navy">{pedidoComprobante.delivery_address}</p>
                        <p className="text-xs text-muted">{pedidoComprobante.city}</p>
                        {pedidoComprobante.notes && <p className="mt-0.5 text-xs text-muted">Notas: {pedidoComprobante.notes}</p>}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-line bg-paper px-5 py-2.5 text-xs text-muted">
                      <span>Estado: <strong className="text-ink">{ESTADOS_PEDIDO.find((e) => e.value === pedidoComprobante.status)?.label || pedidoComprobante.status}</strong></span>
                      <span>Medio de pago: <strong className="text-ink">{traducirMetodoPago(pedidoComprobante.payment_method, pedidoComprobante.bold_payment_method)}</strong></span>
                      {pedidoComprobante.bold_transaction_id && <span>ID Bold: <strong className="text-ink mono">{pedidoComprobante.bold_transaction_id}</strong></span>}
                    </div>
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-line text-xs text-muted">
                        <tr>
                          <th className="py-2.5 px-5 font-semibold">Repuesto</th>
                          <th className="py-2.5 px-3 text-right font-semibold">Cant.</th>
                          <th className="py-2.5 px-3 text-right font-semibold">Unitario</th>
                          <th className="py-2.5 px-5 text-right font-semibold">Subtotal</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pedidoComprobante.items.map((item) => (
                          <tr key={item.sku} className="border-b border-line">
                            <td className="py-2.5 px-5">
                              <span className="font-medium text-navy">{item.name}</span>
                              <span className="block font-mono text-xs text-muted">{item.sku}</span>
                            </td>
                            <td className="py-2.5 px-3 text-right num">{item.quantity}</td>
                            <td className="py-2.5 px-3 text-right num whitespace-nowrap">{cop(item.unit_price_cop)}</td>
                            <td className="py-2.5 px-5 text-right num font-semibold whitespace-nowrap">{cop(item.unit_price_cop * item.quantity)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="flex items-center justify-end bg-paper px-5 py-3.5 text-right">
                      <div>
                        <span className="block text-xs font-semibold text-muted">Total pagado</span>
                        <span className="font-display text-2xl font-bold text-navy num">{cop(pedidoComprobante.total_cop)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
            )
          })()}
          {seccion === 'cotizaciones' && (
            <>
              <h2 className="text-2xl">Solicitudes de cotización</h2>
              <div className="mt-5 rounded-xl border border-line bg-white overflow-hidden">
                <table className="w-full text-left text-sm">
                  <thead className="bg-paper">
                    <tr>{['Cliente', 'Vehículo', 'Solicitud', 'Origen y fecha', 'Estado', 'Acción'].map((head) => <th key={head} className="p-3">{head}</th>)}</tr>
                  </thead>
                  <tbody>
                    {cotizaciones.map((request) => {
                      const refCode = String(request.id || '').slice(0, 8).toUpperCase()
                      const resaltada = cotizacionRefResaltada && cotizacionRefResaltada === refCode
                      return (
                      <tr key={request.id} className={`border-t border-line align-top ${resaltada ? 'bg-teal-tint/60' : ''}`}>
                        <td className="p-3 break-words">
                          <span className="font-semibold">{request.full_name}</span>
                          <span className="block font-mono text-[11px] text-muted">Ref. {refCode}</span>
                          {request.phone && <span className="block text-xs text-muted mono">{request.phone}</span>}
                          {request.email && <span className="block text-xs text-muted break-all">{request.email}</span>}
                        </td>
                        <td className="p-3">
                          {[request.make, request.line, request.year].filter(Boolean).join(' ') || '—'}
                          {request.plate && <span className="block text-xs text-muted mono">Placa: {request.plate}</span>}
                        </td>
                        <td className="p-3 max-w-xs break-words">
                          {request.items.map((item) => <span key={item.sku || item.description} className="mb-1 block">{item.quantity > 1 ? `${item.quantity} × ` : ''}{item.description}</span>)}
                          {request.notes && <span className="block whitespace-pre-wrap text-xs text-muted">{request.notes}</span>}
                        </td>
                        <td className="p-3 text-xs">
                          <span className="block font-medium">{request.source === 'assistant' ? 'Asistente' : request.source === 'specific_part' ? 'Pieza específica' : 'Formulario web'}</span>
                          <span className="text-muted">{fecha(request.submitted_at)}</span>
                        </td>
                        <td className="p-3">
                          <select className="input !min-h-9 !py-1 w-auto" value={request.status} aria-label={`Estado de solicitud ${request.id.slice(0, 8)}`} onChange={async (event) => {
                            try {
                              await api('/api/dashboard/cotizaciones/estado', { method: 'POST', body: JSON.stringify({ id: request.id, estado: event.target.value }) })
                              await cargar()
                            } catch (e) { setError(e.message) }
                          }}>
                            <option value="received">Recibida</option>
                            <option value="in_review">En revisión</option>
                            <option value="quoted">Cotizada</option>
                            <option value="closed">Cerrada</option>
                          </select>
                        </td>
                        <td className="p-3">
                          <button type="button" className="btn btn-sm btn-line text-bad hover:bg-bad-tint" disabled={guardando} onClick={() => pedirConfirmarBorrado('cotizaciones', request.id, `la cotización de ${request.full_name}`)} aria-label={`Borrar cotización de ${request.full_name}`}>
                            <Trash2 size={14} aria-hidden="true" /> Borrar
                          </button>
                        </td>
                      </tr>
                      )
                    })}
                    {!cotizaciones.length && <tr><td className="p-5 text-muted" colSpan="6">Todavía no hay cotizaciones enviadas.</td></tr>}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {seccion === 'recordatorios' && (
            <>
              <h2 className="text-2xl">Recordatorios del asistente</h2>
              <p className="mt-1 max-w-3xl text-sm text-muted">Cuando estén activos, el navegador avisará a los clientes que activaron las notificaciones si su conversación sigue inactiva 24 horas desde el último mensaje. El aviso abre nuevamente el chat del asistente.</p>
              <div className="mt-5 flex flex-wrap items-center gap-4 rounded-xl border border-line bg-white p-5">
                <span className={recordatoriosActivos ? 'chip chip-ok' : 'chip chip-neutral'}>{recordatoriosActivos ? 'Activos' : 'Pausados'}</span>
                <button type="button" className={recordatoriosActivos ? 'btn btn-line' : 'btn btn-dark'} disabled={guardando} onClick={() => cambiarRecordatoriosActivos(!recordatoriosActivos)}>
                  {recordatoriosActivos ? 'Desactivar recordatorios' : 'Activar recordatorios'}
                </button>
                <p className="basis-full text-xs text-muted">El cliente activa los avisos desde el chat y autoriza su recepción en la ventana nativa del navegador.</p>
              </div>
              {errorRecordatorios && <p className="mt-3 text-sm text-bad" role="alert">{errorRecordatorios}</p>}
            </>
          )}
          {seccion === 'gastos' && (
            <>
              <h2 className="text-2xl">Gastos</h2>
              <form className="mt-5 grid gap-3 rounded-xl border border-line bg-white p-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={guardarGasto}>
                <label className="text-sm">Categoría<select className="input mt-1" value={gasto.categoria} onChange={(event) => setGasto({ ...gasto, categoria: event.target.value })}>{categorias.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
                <label className="text-sm">Descripción<input className="input mt-1" required maxLength={160} value={gasto.descripcion} onChange={(event) => setGasto({ ...gasto, descripcion: event.target.value })} /></label>
                <label className="text-sm">Monto (COP)<input className="input mt-1" type="number" min="1" step="1" required value={gasto.monto} onChange={(event) => setGasto({ ...gasto, monto: event.target.value })} /></label>
                <label className="text-sm">Fecha<input className="input mt-1" type="date" required value={gasto.fecha} onChange={(event) => setGasto({ ...gasto, fecha: event.target.value })} /></label>
                <button className="btn btn-dark sm:col-span-2 lg:col-span-4" disabled={guardando}>Registrar gasto</button>
              </form>
              <div className="mt-5 overflow-x-auto rounded-xl border border-line bg-white">
                <table className="w-full text-left text-sm"><thead className="bg-paper"><tr>{['Fecha', 'Categoría', 'Descripción', 'Monto'].map((head) => <th key={head} className="p-3">{head}</th>)}</tr></thead>
                  <tbody>{gastos.map((item) => <tr key={item.id} className="border-t border-line"><td className="p-3">{item.spent_on}</td><td className="p-3">{item.category}</td><td className="p-3">{item.description}</td><td className="p-3">{cop(item.amount_cop)}</td></tr>)}
                    {!gastos.length && <tr><td className="p-5 text-muted" colSpan="4">No hay gastos registrados.</td></tr>}</tbody>
                </table>
              </div>
            </>
          )}
          {seccion === 'productos' && (
            <>
              <div className="flex flex-wrap items-end gap-3">
                <div className="mr-auto">
                  <h2 className="text-2xl">Productos del catálogo</h2>
                </div>
                <button type="button" className="btn btn-sm btn-line" onClick={cargarProductos} disabled={cargandoProductos}>
                  <RefreshCw size={15} aria-hidden="true" /> Actualizar
                </button>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => { setProductoForm({ ...PRODUCTO_VACIO }); setProductoEditSku('') }}>
                  <PackagePlus size={15} aria-hidden="true" /> Nuevo producto
                </button>
              </div>
              <form className="mt-5 grid gap-4 rounded-xl border border-line bg-white p-5 md:grid-cols-2" onSubmit={guardarProducto}>
                <h3 className="text-lg font-semibold md:col-span-2">{productoEditSku ? `Editar ${productoEditSku}` : 'Agregar producto'}</h3>
                <label className="text-sm">SKU
                  <input className="input mt-1" required maxLength={64} pattern="[A-Za-z0-9._-]+" value={productoForm.sku} disabled={Boolean(productoEditSku)} onChange={(event) => setProductoForm({ ...productoForm, sku: event.target.value.toUpperCase() })} />
                </label>
                <label className="text-sm">Nombre del producto
                  <input className="input mt-1" required maxLength={160} value={productoForm.producto} onChange={(event) => setProductoForm({ ...productoForm, producto: event.target.value })} />
                </label>
                <label className="text-sm">Categoría
                  <input className="input mt-1" required maxLength={80} value={productoForm.categoria} onChange={(event) => setProductoForm({ ...productoForm, categoria: event.target.value })} />
                </label>
                <label className="text-sm">Precio de lista (COP)
                  <input className="input mt-1" type="number" min="1" step="1" required value={productoForm.precioCop} onChange={(event) => setProductoForm({ ...productoForm, precioCop: event.target.value })} />
                </label>
                <label className="text-sm">Marca del repuesto
                  <input className="input mt-1" required maxLength={80} value={productoForm.marca} onChange={(event) => setProductoForm({ ...productoForm, marca: event.target.value })} />
                </label>
                <label className="text-sm">Referencia del fabricante
                  <input className="input mt-1" required maxLength={100} value={productoForm.referencia} onChange={(event) => setProductoForm({ ...productoForm, referencia: event.target.value })} />
                </label>
                <label className="text-sm">Proveedor (solo visible en este dashboard)
                  <input className="input mt-1" maxLength={120} value={productoForm.proveedor} onChange={(event) => setProductoForm({ ...productoForm, proveedor: event.target.value })} />
                </label>
                <label className="text-sm">Garantía (meses)
                  <input className="input mt-1" type="number" min="0" max="120" step="1" required value={productoForm.garantiaMeses} onChange={(event) => setProductoForm({ ...productoForm, garantiaMeses: event.target.value })} />
                </label>
                <label className="text-sm md:col-span-2">Imágenes (opcional · hasta 3 URLs, separadas por |)</label>
                <input
                  className="input mt-1 md:col-span-2"
                  placeholder="https://pub-xxx.r2.dev/CarSystem/SKU - 1 principal.png | https://… 2 frontal.png"
                  value={productoForm.imagenUrl || ''}
                  onChange={(event) => setProductoForm({ ...productoForm, imagenUrl: event.target.value })}
                />
                {productoForm.imagenUrl?.trim() && (
                  <div className="md:col-span-2 flex gap-2">
                    {productoForm.imagenUrl.split(/[\|\n]+/).map((u) => u.trim()).filter(Boolean).slice(0, 3).map((url, index) => (
                      <div key={index} className="w-32 overflow-hidden rounded-md border border-line bg-teal-tint">
                        <div className="aspect-video w-full">
                          <img src={url.trim()} alt="" className="size-full object-cover" onError={(e) => { e.currentTarget.parentElement.parentElement.style.opacity = '0.35' }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <label className="text-sm md:col-span-2">Compatibilidad
                  <textarea className="input mt-1" required maxLength={500} rows={2} placeholder="Marca, líneas y años exactamente confirmados" value={productoForm.compatibilidad} onChange={(event) => setProductoForm({ ...productoForm, compatibilidad: event.target.value })} />
                </label>
                <label className="text-sm md:col-span-2">Especificación
                  <textarea className="input mt-1" required maxLength={500} rows={2} value={productoForm.especificacion} onChange={(event) => setProductoForm({ ...productoForm, especificacion: event.target.value })} />
                </label>
                <p className="text-xs text-muted md:col-span-2">Se conservan los encabezados actuales de la hoja. Precio y garantía deben ser números; proveedor no se publica al cliente. Las imágenes deben ser enlaces https (p. ej. del bucket R2); sin imágenes el producto muestra su ícono de categoría.</p>
                <div className="flex gap-2 md:col-span-2">
                  <button type="submit" className="btn btn-dark" disabled={guardando}>
                    {guardando ? 'Guardando…' : productoEditSku ? 'Guardar cambios en Sheets' : 'Agregar a Sheets'}
                  </button>
                  {productoEditSku && <button type="button" className="btn btn-line" onClick={() => { setProductoForm({ ...PRODUCTO_VACIO }); setProductoEditSku('') }}>Cancelar</button>}
                </div>
              </form>
              <div className="mt-5 overflow-x-auto rounded-xl border border-line bg-white">
                <table className="w-full min-w-[1080px] text-left text-sm">
                  <thead className="bg-paper"><tr>{['Imagen', 'SKU', 'Producto', 'Precio COP', 'Compatibilidad', 'Proveedor', 'Acción'].map((head) => <th key={head} className="p-3">{head}</th>)}</tr></thead>
                  <tbody>
                    {productos.map((product) => <tr key={product.sku} className="border-t border-line align-top">
                      <td className="p-3">
                        <div className="w-24 overflow-hidden rounded-md border border-line bg-teal-tint">
                          <div className="aspect-video w-full">
                            {urlsImagenes(product)[0]
                              ? <img src={urlsImagenes(product)[0]} alt="" className="size-full object-cover" loading="lazy" />
                              : <span className="grid size-full place-items-center text-teal-ink"><IconoCategoria categoria={product.categoria} size={22} /></span>}
                          </div>
                        </div>
                      </td>
                      <td className="p-3 font-mono text-xs">{product.sku}</td>
                      <td className="p-3"><span className="font-semibold">{product.producto}</span><span className="block text-xs text-muted">{product.marca} · {product.referencia} · {product.categoria}</span></td>
                      <td className="p-3 whitespace-nowrap">{product.precioCop === null ? 'Sin precio' : cop(product.precioCop)}</td>
                      <td className="p-3 max-w-xs">{product.compatibilidad}</td>
                      <td className="p-3">{product.proveedor || '—'}</td>
                      <td className="p-3"><button type="button" className="btn btn-sm btn-line" onClick={() => editarProducto(product)}><Pencil size={14} aria-hidden="true" /> Editar</button></td>
                    </tr>)}
                    {!cargandoProductos && !productos.length && <tr><td className="p-5 text-muted" colSpan="7">No hay productos para mostrar; verifica el acceso a la hoja.</td></tr>}
                  </tbody>
                </table>
                {cargandoProductos && <p className="p-5 text-sm text-muted" role="status">Leyendo productos de Google Sheets…</p>}
              </div>
            </>
          )}
          {seccion === 'chats' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 className="text-2xl">Chats de clientes</h2>
                <button
                  type="button"
                  role="switch"
                  aria-checked={asesoresOnline}
                  disabled={guardando}
                  onClick={() => cambiarDisponibilidad(!asesoresOnline)}
                  className={`group flex items-center gap-3 rounded-full border px-4 py-2 text-left transition-all duration-200 disabled:opacity-60 ${
                    asesoresOnline
                      ? 'border-emerald-300 bg-emerald-50/90 text-emerald-950 shadow-sm hover:bg-emerald-100/80'
                      : 'border-line bg-white text-ink hover:border-navy/40 hover:bg-paper'
                  }`}
                >
                  <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                    {asesoresOnline && (
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                    )}
                    <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${asesoresOnline ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                  </span>
                  <span className="flex flex-col leading-tight">
                    <span className="text-sm font-semibold">{asesoresOnline ? 'En línea' : 'Desconectado'}</span>
                    <span className="text-[11px] text-muted">{asesoresOnline ? 'Recibiendo chats' : 'Solo responde el bot'}</span>
                  </span>
                  <span
                    aria-hidden="true"
                    className={`ml-1 inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 ${
                      asesoresOnline ? 'bg-emerald-500' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                        asesoresOnline ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </span>
                </button>
              </div>
              <p className="mt-1 text-sm text-muted">Al tomar un chat, el asistente deja de responder. Si estás desconectado, el asistente resuelve solo y avisa al cliente cuando pida hablar con una persona.</p>
              {chatsPendientes > 0 && <p className="mt-3 rounded-lg bg-orange-tint px-4 py-3 text-sm font-semibold text-orange-ink" role="status" aria-live="polite">{chatsPendientes} {chatsPendientes === 1 ? 'cliente solicita' : 'clientes solicitan'} atención de un asesor.</p>}
              <div className="mt-5 grid min-h-[460px] gap-4 lg:h-[min(70vh,620px)] lg:grid-cols-[300px_1fr]">
                <div className="min-h-0 max-h-[320px] overflow-y-auto rounded-xl border border-line bg-white lg:max-h-none" aria-label="Lista de conversaciones">
                  {chats.map((chat) => <button key={chat.id} type="button" className={`block w-full border-b border-line p-4 text-left ${chatId === chat.id ? 'bg-teal-tint' : chat.status === 'waiting_advisor' ? 'bg-orange-tint' : ''}`} onClick={() => setChatId(chat.id)}>
                    <span className="flex items-center justify-between gap-2 font-semibold"><span>{chat.customer_name || 'Cliente'}</span><span className="text-xs text-muted">{estadoChat[chat.status]}</span></span>
                    <span className="mt-1 block truncate text-sm text-muted">{chat.last_message || 'Sin mensajes'}</span>
                    <span className="mt-1 block text-xs text-muted">{fecha(chat.updated_at)}</span>
                  </button>)}
                  {!chats.length && <p className="p-4 text-sm text-muted">Todavía no hay conversaciones.</p>}
                </div>
                <div className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-white">
                  {chatSeleccionado ? (() => {
                    const refsEnChat = [...new Set(
                      mensajes
                        .filter((m) => m.role === 'assistant')
                        .flatMap((m) => [...String(m.content || '').matchAll(/Ref\.\s*([A-Z0-9]{6,12})/gi)].map((match) => match[1].toUpperCase())),
                    )]
                    return <>
                    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line p-4">
                      <div className="mr-auto">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold">{chatSeleccionado.customer_name || 'Chat con cliente'}</h3>
                          {refsEnChat.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setCotizacionRefResaltada(refsEnChat[0])
                                setSeccion('cotizaciones')
                              }}
                              className="chip chip-ok cursor-pointer text-[11px] hover:opacity-85"
                              title="Ver en la pestaña de Cotizaciones"
                            >
                              Cotización tomada · Ref. {refsEnChat.join(', ')}
                            </button>
                          )}
                        </div>
                        <p className="text-xs text-muted">{estadoChat[chatSeleccionado.status]}</p>
                      </div>
                      {chatSeleccionado.status === 'waiting_advisor' && <button type="button" className="btn btn-sm btn-primary" disabled={guardando} onClick={() => accionChat('take')}>Tomar chat</button>}
                      {chatSeleccionado.status === 'assigned' && <button type="button" className="btn btn-sm btn-line" disabled={guardando} onClick={() => accionChat('close')}>Finalizar atención</button>}
                      {chatSeleccionado.status === 'closed' && (
                        <>
                          <button type="button" className="btn btn-sm btn-primary" disabled={guardando} onClick={() => accionChat('reopen', { modo: 'advisor' })}>Contactar de nuevo</button>
                          <button type="button" className="btn btn-sm btn-line" disabled={guardando} onClick={() => accionChat('reopen', { modo: 'bot' })}>Reactivar bot</button>
                        </>
                      )}
                      <button type="button" className="btn btn-sm btn-line text-bad hover:bg-bad-tint" disabled={guardando} onClick={() => pedirConfirmarBorrado('chats', chatSeleccionado.id, `el chat de ${chatSeleccionado.customer_name || 'este cliente'}`)}>
                        <Trash2 size={14} aria-hidden="true" /> Borrar chat
                      </button>
                    </div>
                    <div ref={chatScrollRef} className="min-h-0 grow space-y-3 overflow-y-auto bg-[#e8edf1] p-4" aria-live="polite">
                      {mensajes.map((message, index) => {
                        const date = fechaMensaje(message.created_at)
                        const dia = date ? claveDia(date) : null
                        const diaAnterior = fechaMensaje(mensajes[index - 1]?.created_at)
                        const muestraSeparador = date && (!diaAnterior || dia !== claveDia(diaAnterior))
                        const esRespuestaInterna = message.role === 'advisor' || message.role === 'assistant'
                        const remitente = message.role === 'customer' ? 'Cliente' : message.role === 'advisor' ? 'Asesor' : 'Asistente'

                        return (
                          <div key={message.id}>
                            {muestraSeparador && <div className="my-4 flex justify-center"><span className="rounded-full bg-white/80 px-3 py-1 text-xs font-medium text-muted shadow-sm">{etiquetaDia(date)}</span></div>}
                            <div className={`flex ${esRespuestaInterna ? 'justify-end' : 'justify-start'}`}>
                              <div className={`max-w-[85%] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm ${esRespuestaInterna ? 'bg-[#2563eb] text-white' : 'bg-white text-ink'}`}>
                                <span className={`mb-1 block text-[10px] font-semibold uppercase ${esRespuestaInterna ? 'text-white/75' : 'text-muted'}`}>{remitente}</span>
                                {message.content}
                                {date && <span className={`mt-1 block text-right text-[10px] ${esRespuestaInterna ? 'text-white/75' : 'text-muted'}`}>{horaMensaje(date)}</span>}
                              </div>
                            </div>
                          </div>
                        )
                      })}
                      {customerTyping && (
                        <div className="flex justify-start">
                          <div className="rounded-lg bg-white px-3 py-2 text-sm">
                            <span className="mb-1 block text-[10px] font-semibold uppercase text-muted">Cliente</span>
                            <span className="inline-flex items-center gap-1 py-0.5" aria-label="El cliente está escribiendo">
                              <span className="dot" /><span className="dot" /><span className="dot" />
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                    {chatSeleccionado.status !== 'closed' && <form className="flex shrink-0 gap-2 border-t border-line p-3" onSubmit={(event) => { event.preventDefault(); accionChat('reply', { texto: respuesta }) }}>
                      <input className="input" value={respuesta} onChange={(event) => notificarEscribiendoAsesor(event.target.value)} placeholder="Escribe una respuesta…" maxLength={2000} required disabled={chatSeleccionado.status !== 'assigned'} />
                      <button className="btn btn-dark !px-3" disabled={guardando || !respuesta.trim() || chatSeleccionado.status !== 'assigned'} aria-label="Enviar respuesta"><Send size={17} /></button>
                    </form>}
                  </>
                  })() : <div className="grid grow place-items-center p-8 text-center text-muted"><div><MessageSquare className="mx-auto mb-2" /><p>Selecciona una conversación para verla.</p></div></div>}
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  )
}
