import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, LogOut, MessageSquare, Send } from 'lucide-react'
import { cop } from '../lib/format.js'
import { apiFetch, clearAuthToken } from '../lib/api.js'

async function api(path, options = {}) {
  const response = await apiFetch(path, options)
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || `El servidor respondió ${response.status}`)
  return data
}

function fecha(value) {
  return value ? new Date(value).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' }) : '—'
}

const estadoChat = {
  open: 'Con asistente',
  waiting_advisor: 'Requiere asesor',
  assigned: 'En atención',
  closed: 'Finalizado',
}

export default function DashboardAsesores() {
  const navigate = useNavigate()
  const [seccion, setSeccion] = useState('resumen')
  const [resumen, setResumen] = useState(null)
  const [pedidos, setPedidos] = useState([])
  const [cotizaciones, setCotizaciones] = useState([])
  const [gastos, setGastos] = useState([])
  const [categorias, setCategorias] = useState([])
  const [chats, setChats] = useState([])
  const [chatId, setChatId] = useState('')
  const [mensajes, setMensajes] = useState([])
  const [respuesta, setRespuesta] = useState('')
  const [gasto, setGasto] = useState({ categoria: 'other', descripcion: '', monto: '', fecha: new Date().toISOString().slice(0, 10) })
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [autenticando, setAutenticando] = useState(true)
  const [autenticado, setAutenticado] = useState(false)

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
        setAutenticando(false)
      }
    })
    return () => { active = false }
  }, [navigate])

  const cargar = useCallback(async () => {
    try {
      const [summary, orderData, quoteData, expenseData, chatData] = await Promise.all([
        api('/api/dashboard/resumen'),
        api('/api/dashboard/pedidos'),
        api('/api/dashboard/cotizaciones'),
        api('/api/dashboard/gastos'),
        api('/api/dashboard/chats'),
      ])
      setResumen(summary)
      setPedidos(orderData.pedidos)
      setCotizaciones(quoteData.cotizaciones)
      setGastos(expenseData.gastos)
      setCategorias(expenseData.categorias)
      setChats(chatData.chats)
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
      return
    }
    try {
      const data = await api(`/api/dashboard/chats/${chatId}`)
      setMensajes(data.mensajes)
    } catch (e) {
      setError(e.message)
    }
  }, [chatId])

  useEffect(() => {
    cargarMensajes()
    if (!chatId) return undefined
    const timer = window.setInterval(cargarMensajes, 3000)
    return () => window.clearInterval(timer)
  }, [cargarMensajes, chatId])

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

  const chatSeleccionado = chats.find((chat) => chat.id === chatId)
  const chatsPendientes = chats.filter((chat) => chat.status === 'waiting_advisor').length
  const cotizacionesPendientes = cotizaciones.filter((request) => request.status === 'received' || request.status === 'in_review').length
  const nav = [
    ['resumen', 'Resumen'],
    ['pedidos', 'Ventas y pedidos'],
    ['cotizaciones', 'Cotizaciones'],
    ['gastos', 'Gastos'],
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
          {seccion === 'resumen' && (
            <>
              <h2 className="text-2xl">Resumen del negocio</h2>
              <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Metric label="Pedidos" value={resumen?.orders?.count ?? '—'} />
                <Metric label="Ventas registradas" value={cop(resumen?.orders?.revenue || 0)} />
                <Metric label="Gastos" value={cop(resumen?.expenses?.total || 0)} />
                <Metric label="Chats por atender" value={resumen?.conversationsWaiting ?? '—'} />
              </div>
            </>
          )}
          {seccion === 'pedidos' && (
            <>
              <h2 className="text-2xl">Ventas y pedidos</h2>
              <div className="mt-5 overflow-x-auto rounded-xl border border-line bg-white">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="bg-paper"><tr>{['Pedido', 'Cliente', 'Fecha', 'Estado', 'Artículos', 'Total'].map((head) => <th key={head} className="p-3">{head}</th>)}</tr></thead>
                  <tbody>
                    {pedidos.map((pedido) => <tr key={pedido.id} className="border-t border-line align-top">
                      <td className="p-3 font-mono text-xs">{pedido.id.slice(0, 8)}</td>
                      <td className="p-3">{pedido.full_name}<span className="block text-xs text-muted">{pedido.email}</span></td>
                      <td className="p-3">{fecha(pedido.created_at)}</td>
                      <td className="p-3"><select className="input !min-h-9 !py-1" value={pedido.status} onChange={async (event) => {
                        try {
                          await api('/api/dashboard/pedidos/estado', { method: 'POST', body: JSON.stringify({ id: pedido.id, estado: event.target.value }) })
                          await cargar()
                        } catch (e) { setError(e.message) }
                      }}>
                        {['paid', 'confirmed', 'preparing', 'dispatched', 'delivered', 'cancelled'].map((status) => <option key={status} value={status}>{status}</option>)}
                      </select></td>
                      <td className="p-3">{pedido.items.map((item) => `${item.quantity} × ${item.name}`).join(', ')}</td>
                      <td className="p-3 whitespace-nowrap">{cop(pedido.total_cop)}</td>
                    </tr>)}
                    {!pedidos.length && <tr><td className="p-5 text-muted" colSpan="6">Todavía no hay compras registradas.</td></tr>}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {seccion === 'cotizaciones' && (
            <>
              <h2 className="text-2xl">Solicitudes de cotización</h2>
              <p className="mt-1 text-sm text-muted">Aquí aparecen las solicitudes que el cliente revisó y envió desde el formulario, incluidas las preparadas con el asistente.</p>
              <div className="mt-5 overflow-x-auto rounded-xl border border-line bg-white">
                <table className="w-full min-w-[980px] text-left text-sm">
                  <thead className="bg-paper">
                    <tr>{['Cliente y contacto', 'Vehículo', 'Solicitud', 'Origen', 'Fecha', 'Estado'].map((head) => <th key={head} className="p-3">{head}</th>)}</tr>
                  </thead>
                  <tbody>
                    {cotizaciones.map((request) => (
                      <tr key={request.id} className="border-t border-line align-top">
                        <td className="p-3">
                          <span className="font-semibold">{request.full_name}</span>
                          {request.phone && <span className="block text-xs text-muted">{request.phone}</span>}
                          {request.email && <span className="block text-xs text-muted">{request.email}</span>}
                        </td>
                        <td className="p-3">
                          {[request.make, request.line, request.year].filter(Boolean).join(' ') || '—'}
                          {request.plate && <span className="block text-xs text-muted">Placa: {request.plate}</span>}
                        </td>
                        <td className="max-w-sm p-3">
                          {request.items.map((item) => <span key={item.sku || item.description} className="mb-1 block">{item.quantity > 1 ? `${item.quantity} × ` : ''}{item.description}</span>)}
                          {request.notes && <span className="block whitespace-pre-wrap text-xs text-muted">{request.notes}</span>}
                        </td>
                        <td className="p-3">{request.source === 'assistant' ? 'Asistente' : request.source === 'specific_part' ? 'Pieza específica' : 'Formulario web'}</td>
                        <td className="whitespace-nowrap p-3">{fecha(request.submitted_at)}</td>
                        <td className="p-3">
                          <select className="input !min-h-9 !py-1" value={request.status} aria-label={`Estado de solicitud ${request.id.slice(0, 8)}`} onChange={async (event) => {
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
                      </tr>
                    ))}
                    {!cotizaciones.length && <tr><td className="p-5 text-muted" colSpan="6">Todavía no hay cotizaciones enviadas.</td></tr>}
                  </tbody>
                </table>
              </div>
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
          {seccion === 'chats' && (
            <>
              <h2 className="text-2xl">Chats de clientes</h2>
              <p className="mt-1 text-sm text-muted">La bandeja se actualiza automáticamente. Al tomar un chat, el bot deja de responder.</p>
              {chatsPendientes > 0 && <p className="mt-3 rounded-lg bg-orange-tint px-4 py-3 text-sm font-semibold text-orange-ink" role="status" aria-live="polite">{chatsPendientes} {chatsPendientes === 1 ? 'cliente solicita' : 'clientes solicitan'} atención de un asesor.</p>}
              <div className="mt-5 grid min-h-[520px] gap-4 lg:grid-cols-[300px_1fr]">
                <div className="overflow-y-auto rounded-xl border border-line bg-white" aria-label="Lista de conversaciones">
                  {chats.map((chat) => <button key={chat.id} type="button" className={`block w-full border-b border-line p-4 text-left ${chatId === chat.id ? 'bg-teal-tint' : chat.status === 'waiting_advisor' ? 'bg-orange-tint' : ''}`} onClick={() => setChatId(chat.id)}>
                    <span className="flex items-center justify-between gap-2 font-semibold"><span>{chat.customer_name || 'Cliente'}</span><span className="text-xs text-muted">{estadoChat[chat.status]}</span></span>
                    <span className="mt-1 block truncate text-sm text-muted">{chat.last_message || 'Sin mensajes'}</span>
                    <span className="mt-1 block text-xs text-muted">{fecha(chat.updated_at)}</span>
                  </button>)}
                  {!chats.length && <p className="p-4 text-sm text-muted">Todavía no hay conversaciones.</p>}
                </div>
                <div className="flex min-w-0 flex-col rounded-xl border border-line bg-white">
                  {chatSeleccionado ? <>
                    <div className="flex flex-wrap items-center gap-2 border-b border-line p-4">
                      <div className="mr-auto"><h3 className="font-semibold">{chatSeleccionado.customer_name || 'Chat con cliente'}</h3><p className="text-xs text-muted">{estadoChat[chatSeleccionado.status]}</p></div>
                      {chatSeleccionado.status === 'waiting_advisor' && <button className="btn btn-sm btn-primary" disabled={guardando} onClick={() => accionChat('take')}>Tomar chat</button>}
                      {chatSeleccionado.status === 'assigned' && <button className="btn btn-sm btn-line" disabled={guardando} onClick={() => accionChat('close')}>Finalizar atención</button>}
                      {chatSeleccionado.status === 'closed' && <button className="btn btn-sm btn-line" disabled={guardando} onClick={() => accionChat('reopen')}>Reactivar bot</button>}
                    </div>
                    <div className="grow space-y-3 overflow-y-auto bg-[#e8edf1] p-4" aria-live="polite">
                      {mensajes.map((message) => <div key={message.id} className={`flex ${message.role === 'customer' ? 'justify-end' : ''}`}>
                        <p className={`max-w-[85%] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm ${message.role === 'customer' ? 'bg-[#cdeaf2]' : 'bg-white'}`}><span className="mb-1 block text-[10px] font-semibold uppercase text-muted">{message.role === 'customer' ? 'Cliente' : message.role === 'advisor' ? 'Asesor' : 'Asistente'}</span>{message.content}</p>
                      </div>)}
                    </div>
                    {chatSeleccionado.status !== 'closed' && <form className="flex gap-2 border-t border-line p-3" onSubmit={(event) => { event.preventDefault(); accionChat('reply', { texto: respuesta }) }}>
                      <input className="input" value={respuesta} onChange={(event) => setRespuesta(event.target.value)} placeholder="Escribe una respuesta…" maxLength={2000} required disabled={chatSeleccionado.status !== 'assigned'} />
                      <button className="btn btn-dark !px-3" disabled={guardando || !respuesta.trim() || chatSeleccionado.status !== 'assigned'} aria-label="Enviar respuesta"><Send size={17} /></button>
                    </form>}
                  </> : <div className="grid grow place-items-center p-8 text-center text-muted"><div><MessageSquare className="mx-auto mb-2" /><p>Selecciona una conversación para verla.</p></div></div>}
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  )
}

function Metric({ label, value }) {
  return <article className="rounded-xl border border-line bg-white p-5"><p className="text-sm text-muted">{label}</p><p className="mt-2 text-2xl font-bold">{value}</p></article>
}
