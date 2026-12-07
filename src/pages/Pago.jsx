import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, Loader2, Lock, MessageCircle, Printer, RefreshCw, ShieldCheck } from 'lucide-react'
import { useQuote } from '../lib/quote.jsx'
import { apiFetch } from '../lib/api.js'
import { loadBoldCheckout } from '../lib/bold.js'
import { cop, traducirMetodoPago } from '../lib/format.js'
import { useCatalog } from '../lib/catalog-store.jsx'
import { isValidColombianPhone, isValidEmail, normalizeColombianPhone, normalizeEmail } from '../lib/auth-security.js'
import { empresa } from '../config/empresa.js'
import { Cabecera } from '../components/ui.jsx'
import { Consentimiento, Field, inputProps } from '../components/forms.jsx'

const DRAFT_KEY = 'carsystem.pago.draft.v1'
const PENDING_KEY = 'carsystem.pago.pending.v1'

const FORM_VACIO = {
  nombre: '',
  tipoCliente: 'individual',
  correo: '',
  celular: '',
  ciudad: '',
  direccion: '',
  notas: '',
  consentimiento: false,
}

function readStorageJson(key) {
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function writeStorageJson(key, value) {
  try {
    if (value === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Almacenamiento no disponible.
  }
}

function validar(f) {
  const e = {}
  if (!f.nombre.trim()) e.nombre = 'Escribe tu nombre completo o la razón social.'
  if (!isValidEmail(f.correo)) e.correo = 'Escribe un correo electrónico válido para enviarte el comprobante.'
  if (!isValidColombianPhone(f.celular)) e.celular = 'Escribe un celular colombiano válido de 10 dígitos que empiece por 3.'
  if (!f.ciudad.trim()) e.ciudad = 'Indica la ciudad.'
  if (!f.direccion.trim() || f.direccion.trim().length < 5) e.direccion = 'Indica la dirección de entrega.'
  if (!f.consentimiento) e.consentimiento = 'Necesitamos tu autorización para tratar tus datos y registrar el pedido.'
  return e
}

function formatErrorBackend(code, data = {}) {
  switch (code) {
    case 'pasarela_no_configurada':
      return 'La pasarela de pagos Bold aún no tiene configurada la llave secreta en el servidor.'
    case 'almacenamiento_no_configurado':
      return 'El almacenamiento de pedidos no está configurado todavía.'
    case 'sin_stock':
      return `No hay stock suficiente para ${data.producto || 'una referencia'} (disponible: ${data.disponible ?? 0}). Ajusta la cantidad en tu carrito.`
    case 'monto_minimo':
      return 'El valor mínimo para procesar un pago en línea es de $1.000 COP.'
    case 'precio_no_disponible':
      return 'Alguna referencia no tiene un precio vigente en el catálogo.'
    case 'monto_no_coincide':
      return 'El monto reportado por la pasarela no coincide con el pedido. Contacta a un asesor.'
    case 'consulta_bold_fallida':
      return 'No pudimos confirmar el estado del pago con Bold en este momento. Intenta verificar nuevamente.'
    default:
      return 'No se pudo iniciar el pago con Bold. Inténtalo nuevamente.'
  }
}

function Resumen({ items, total, porSku }) {
  return (
    <aside className="bg-paper border border-line rounded-xl p-6 self-start lg:sticky lg:top-24" aria-label="Resumen del pedido">
      <h2 className="text-xl">Resumen del pedido</h2>
      <ul className="mt-4 border-t border-navy">
        {items.map((i) => {
          const p = porSku(i.sku)
          if (!p) return <li key={i.sku} className="py-3 border-b border-line text-sm text-bad">{i.qty} × {i.sku}: no disponible en el catálogo actual.</li>
          return (
            <li key={i.sku} className="py-3 border-b border-line flex justify-between gap-4 text-sm">
              <span>
                <span className="font-medium">{i.qty} × {p.producto}</span>
                <span className="block mono text-xs text-muted">{p.sku} · {p.referencia}</span>
              </span>
              <span className="num font-medium whitespace-nowrap">
                {p.precioCop === null ? 'Por confirmar' : cop(p.precioCop * i.qty)}
              </span>
            </li>
          )
        })}
      </ul>
      <div className="flex justify-between items-baseline mt-4">
        <span className="font-semibold">Total</span>
        <span className="font-display text-2xl font-bold num">{cop(total)}</span>
      </div>
      <p className="text-xs text-muted mt-3">
        El pago se procesa directamente en Bold dentro de esta misma página. Tras aprobarse, un asesor confirma la compatibilidad y coordina el despacho.
      </p>
    </aside>
  )
}

export default function Pago() {
  const q = useQuote()
  const nav = useNavigate()
  const location = useLocation()
  const { user } = useOutletContext() || {}
  const cuentaCliente = user?.autenticado && user?.role === 'customer' ? user : null
  const { porSku, loading: cargandoCatalogo, error: errorCatalogo, recargar } = useCatalog()

  const [f, setF] = useState(() => {
    const savedDraft = readStorageJson(DRAFT_KEY)
    return {
      ...FORM_VACIO,
      ...(savedDraft && typeof savedDraft === 'object' ? savedDraft : {}),
      nombre: savedDraft?.nombre || q.datos.nombre || '',
      correo: savedDraft?.correo || q.datos.correo || '',
      celular: savedDraft?.celular || normalizeColombianPhone(q.datos.telefono || ''),
      consentimiento: Boolean(savedDraft?.consentimiento ?? q.datos.consentimiento),
    }
  })

  const [errores, setErrores] = useState({})
  const [errorPedido, setErrorPedido] = useState('')
  const [estado, setEstado] = useState('editando') // editando | iniciando | verificando | pendiente | rechazado
  const [pendiente, setPendiente] = useState(() => readStorageJson(PENDING_KEY))
  const [editarContacto, setEditarContacto] = useState(() => {
    const saved = readStorageJson(DRAFT_KEY)
    const nombre = saved?.nombre || q.datos.nombre || ''
    const correo = saved?.correo || q.datos.correo || ''
    const celular = saved?.celular || normalizeColombianPhone(q.datos.telefono || '')
    return !(nombre.trim() && isValidEmail(correo) && isValidColombianPhone(celular))
  })
  const prefilledAccountRef = useRef('')
  const verifiedOnMountRef = useRef(false)
  const alertaRef = useRef(null)

  const set = (patch) => setF((s) => ({ ...s, ...patch }))
  const { items } = q

  useEffect(() => {
    if (estado === 'rechazado' || errorPedido) {
      alertaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [estado, errorPedido])

  useEffect(() => {
    writeStorageJson(DRAFT_KEY, f)
  }, [f])

  useEffect(() => {
    if (!cuentaCliente) {
      prefilledAccountRef.current = ''
      return
    }
    if (prefilledAccountRef.current === cuentaCliente.id) return
    prefilledAccountRef.current = cuentaCliente.id
    setF((s) => ({
      ...s,
      nombre: s.nombre || cuentaCliente.nombre || '',
      correo: s.correo || cuentaCliente.email || '',
      celular: s.celular || normalizeColombianPhone(cuentaCliente.telefono || ''),
      tipoCliente: cuentaCliente.tipo === 'workshop' ? 'workshop' : 'individual',
    }))
  }, [cuentaCliente])

  const finalizarAprobado = useCallback((orderId, receiptToken) => {
    if (receiptToken) {
      try {
        window.sessionStorage.setItem(`carsystem.receipt.${orderId}`, receiptToken)
      } catch {
        // Ignorar si sessionStorage falla.
      }
    }
    writeStorageJson(PENDING_KEY, null)
    writeStorageJson(DRAFT_KEY, null)
    setPendiente(null)
    q.limpiar()
    nav(`/pago/exito/${orderId}`, { replace: true })
  }, [nav, q])

  const verificarOrden = useCallback(async (orderId, receiptTokenFallback = '') => {
    if (!orderId) return
    setEstado('verificando')
    setErrorPedido('')
    try {
      const response = await apiFetch('/api/orders/bold/verify', {
        method: 'POST',
        body: JSON.stringify({ orderId }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(formatErrorBackend(data.error, data))
      }
      if (data.status === 'approved') {
        const storedPending = readStorageJson(PENDING_KEY)
        const token = receiptTokenFallback || storedPending?.receiptToken || window.sessionStorage.getItem(`carsystem.receipt.${orderId}`) || ''
        finalizarAprobado(data.id || orderId, token)
        return
      }
      if (data.status === 'rejected') {
        writeStorageJson(PENDING_KEY, null)
        setPendiente(null)
        setEstado('rechazado')
        return
      }
      setEstado('pendiente')
    } catch (error) {
      setEstado('pendiente')
      setErrorPedido(error.message || 'No se pudo verificar el estado del pago.')
    }
  }, [finalizarAprobado])

  useEffect(() => {
    if (verifiedOnMountRef.current) return
    verifiedOnMountRef.current = true
    const params = new URLSearchParams(location.search)
    const boldOrderId = params.get('bold-order-id')
    const storedPending = readStorageJson(PENDING_KEY)

    if (boldOrderId) {
      const cleanUrl = `${location.pathname}`
      window.history.replaceState({}, '', cleanUrl)
      verificarOrden(boldOrderId, storedPending?.orderId === boldOrderId ? storedPending.receiptToken : '')
      return
    }
    if (storedPending?.orderId) {
      setPendiente(storedPending)
      verificarOrden(storedPending.orderId, storedPending.receiptToken)
    }
  }, [location.pathname, location.search, verificarOrden])

  const abrirModalBold = async (config) => {
    const BoldCheckout = await loadBoldCheckout()
    const checkout = new BoldCheckout({
      orderId: config.orderId,
      currency: config.currency || 'COP',
      amount: String(config.amount),
      apiKey: config.apiKey,
      integritySignature: config.integritySignature,
      description: config.description,
      redirectionUrl: config.redirectionUrl,
      renderMode: 'embedded',
      customerData: JSON.stringify(config.customerData),
    })
    checkout.open()
  }

  const reanudarPagoPendiente = async () => {
    if (!pendiente?.boldConfig) return
    setErrorPedido('')
    setEstado('iniciando')
    try {
      await abrirModalBold(pendiente.boldConfig)
      setEstado('pendiente')
    } catch (error) {
      setEstado('pendiente')
      setErrorPedido(error.message || 'No se pudo reabrir la pasarela de Bold.')
    }
  }

  const descartarPendiente = () => {
    writeStorageJson(PENDING_KEY, null)
    setPendiente(null)
    setEstado('editando')
    setErrorPedido('')
  }

  const errorCorreoVivo = f.correo.trim()
    ? (isValidEmail(f.correo) ? '' : 'Escribe un correo electrónico válido para enviarte el comprobante.')
    : errores.correo
  const errorCelularVivo = f.celular.trim()
    ? (isValidColombianPhone(f.celular) ? '' : 'Escribe un celular colombiano válido de 10 dígitos que empiece por 3.')
    : errores.celular

  const total = items.reduce((sum, item) => sum + (porSku(item.sku)?.precioCop || 0) * item.qty, 0)
  const productosConPrecio = !cargandoCatalogo && !errorCatalogo && items.every((item) => {
    const product = porSku(item.sku)
    return product && Number.isSafeInteger(product.precioCop) && product.precioCop > 0
  })
  const itemSinStock = !cargandoCatalogo && !errorCatalogo
    ? items.find((item) => {
      const product = porSku(item.sku)
      return product && typeof product.stockDisponible === 'number' && item.qty > product.stockDisponible
    })
    : null

  if (items.length === 0 && estado !== 'verificando' && !pendiente) {
    return (
      <>
        <Cabecera titulo="Pagar">Aún no hay referencias para pagar.</Cabecera>
        <div className="wrap py-10">
          <div className="border border-dashed border-[#9db0c0] rounded-lg p-8 text-center max-w-xl">
            <p className="font-medium">Tu lista está vacía.</p>
            <p className="text-sm text-muted mt-1">Agrega repuestos desde el catálogo para continuar.</p>
            <Link to="/catalogo" className="btn btn-dark mt-5">Ir al catálogo</Link>
          </div>
        </div>
      </>
    )
  }

  const pagar = async (e) => {
    e.preventDefault()
    const err = validar(f)
    if (!productosConPrecio) err.items = 'No se puede calcular el pedido con seguridad sin precios vigentes del catálogo.'
    if (total < 1000) err.items = 'El valor mínimo para pagar en línea es de $1.000 COP.'
    if (itemSinStock) {
      const prod = porSku(itemSinStock.sku)
      err.items = `No hay stock suficiente para ${prod?.producto || itemSinStock.sku} (disponible: ${Math.max(0, prod?.stockDisponible ?? 0)}). Ajusta la cantidad en tu carrito.`
    }
    setErrores(err)
    if (Object.keys(err).length) {
      if (err.nombre || err.correo || err.celular) setEditarContacto(true)
      window.setTimeout(() => document.getElementById(Object.keys(err)[0])?.focus(), 0)
      return
    }

    setEstado('iniciando')
    setErrorPedido('')

    try {
      const response = await apiFetch('/api/orders/bold/init', {
        method: 'POST',
        body: JSON.stringify({
          nombre: f.nombre.trim(),
          tipoCliente: cuentaCliente ? (cuentaCliente.tipo === 'workshop' ? 'workshop' : 'individual') : f.tipoCliente,
          correo: normalizeEmail(f.correo),
          celular: normalizeColombianPhone(f.celular),
          ciudad: f.ciudad.trim(),
          direccion: f.direccion.trim(),
          notas: f.notas.trim(),
          consentimiento: true,
          items: items.map((item) => ({ sku: item.sku, cantidad: item.qty })),
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok || !data.orderId) {
        throw new Error(formatErrorBackend(data.error, data))
      }

      const pendingRecord = {
        orderId: data.orderId,
        receiptToken: data.receiptToken,
        total: Number(data.amount),
        createdAt: Date.now(),
        boldConfig: {
          orderId: data.orderId,
          amount: data.amount,
          currency: data.currency,
          apiKey: data.apiKey,
          integritySignature: data.integritySignature,
          description: data.description,
          redirectionUrl: data.redirectionUrl,
          customerData: data.customerData,
        },
      }
      writeStorageJson(PENDING_KEY, pendingRecord)
      try {
        window.sessionStorage.setItem(`carsystem.receipt.${data.orderId}`, data.receiptToken)
      } catch {
        // Ignorar si sessionStorage falla.
      }
      setPendiente(pendingRecord)

      await abrirModalBold(pendingRecord.boldConfig)
      setEstado('pendiente')
    } catch (error) {
      setEstado('editando')
      setErrorPedido(error.message || 'No se pudo abrir la pasarela de pago.')
    }
  }

  const procesando = estado === 'iniciando' || estado === 'verificando'
  const contactoCompleto = Boolean(f.nombre.trim() && isValidEmail(f.correo) && isValidColombianPhone(f.celular))

  return (
    <>
      <Cabecera titulo="Pagar">
        Confirma tu dirección de entrega y paga en línea con Bold sin salir de esta página. También puedes{' '}
        <Link to="/cotizacion" className="link">revisar tu carrito</Link>.
      </Cabecera>
      <div className="wrap py-10 grid gap-10 lg:grid-cols-[1.15fr_0.85fr]">
        <form className="grid gap-8" onSubmit={pagar} noValidate>
          <div ref={alertaRef} className="grid gap-3 empty:hidden">
            {estado === 'rechazado' && (
              <p className="text-sm bg-bad-tint text-bad border border-bad/25 rounded-lg px-4 py-3 font-medium" role="alert">
                El pago no fue aprobado por Bold. Verifica tu medio de pago o intenta nuevamente.
              </p>
            )}
            {errorPedido && (
              <p className="text-sm bg-bad-tint text-bad border border-bad/25 rounded-lg px-4 py-3 font-medium" role="alert">
                {errorPedido}
              </p>
            )}
          </div>
          {estado === 'verificando' && (
            <div className="rounded-xl border border-navy bg-paper p-5 flex items-center gap-3" role="status">
              <Loader2 size={20} className="animate-spin text-navy shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">Verificando pago con Bold</p>
                <p className="text-sm text-muted">Estamos confirmando el estado de tu transacción.</p>
              </div>
            </div>
          )}

          {estado === 'pendiente' && pendiente && (
            <div className="rounded-xl border border-navy bg-paper p-5 grid gap-4" role="status">
              <div>
                <p className="font-semibold">Pago en curso ({cop(pendiente.total)})</p>
                <p className="text-sm text-muted mt-1">
                  Referencia <span className="mono">{pendiente.orderId.slice(0, 8).toUpperCase()}</span>. Si cerraste la ventana de Bold o la página se recargó, puedes reanudar el pago o verificar si ya quedó aprobado.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <button type="button" className="btn btn-primary btn-sm" onClick={reanudarPagoPendiente} disabled={procesando}>
                  <Lock size={15} aria-hidden="true" /> Reanudar pago en Bold
                </button>
                <button type="button" className="btn btn-dark btn-sm" onClick={() => verificarOrden(pendiente.orderId, pendiente.receiptToken)} disabled={procesando}>
                  <RefreshCw size={15} aria-hidden="true" /> Verificar estado
                </button>
                <button type="button" className="btn btn-line btn-sm" onClick={descartarPendiente} disabled={procesando}>
                  Editar datos
                </button>
              </div>
            </div>
          )}

          {(cargandoCatalogo || errorCatalogo || !productosConPrecio) && (
            <div className="rounded-lg border border-line bg-white p-4 text-sm" role={errorCatalogo ? 'alert' : 'status'}>
              <p>{cargandoCatalogo ? 'Consultando los precios vigentes del catálogo…' : errorCatalogo || 'Alguna referencia no tiene un precio vigente en el catálogo. El pedido no se puede cobrar hasta confirmarlo.'}</p>
              {errorCatalogo && <button type="button" className="btn btn-line btn-sm mt-3" onClick={recargar}>Intentar de nuevo</button>}
            </div>
          )}
          {errores.items && <p className="text-sm text-bad" role="alert">{errores.items}</p>}

          <fieldset className="grid gap-5">
            <div className="flex items-center justify-between gap-4">
              <legend className="text-2xl font-display font-bold">Entrega y contacto</legend>
              {contactoCompleto && (
                <button type="button" className="btn btn-sm btn-line" onClick={() => setEditarContacto((v) => !v)}>
                  {editarContacto ? 'Ocultar contacto' : 'Editar contacto'}
                </button>
              )}
            </div>

            {!editarContacto && contactoCompleto ? (
              <div className="rounded-lg border border-line bg-paper px-4 py-3 text-sm flex flex-wrap gap-x-6 gap-y-1">
                <span><strong className="text-navy">{f.nombre}</strong></span>
                <span className="text-muted">{f.correo}</span>
                <span className="text-muted mono">{f.celular}</span>
              </div>
            ) : (
              <>
                <Field id="nombre" label="Nombre completo o razón social" error={errores.nombre}>
                  <input {...inputProps('nombre', errores.nombre)} autoComplete="name" value={f.nombre} onChange={(e) => set({ nombre: e.target.value })} />
                </Field>
                {!cuentaCliente && (
                  <Field id="tipoCliente" label="Tipo de cliente">
                    <select {...inputProps('tipoCliente')} value={f.tipoCliente} onChange={(e) => set({ tipoCliente: e.target.value })}>
                      <option value="individual">Particular</option>
                      <option value="workshop">Taller</option>
                    </select>
                  </Field>
                )}
                <div className="grid sm:grid-cols-2 gap-5">
                  <Field id="correo" label="Correo electrónico" error={errorCorreoVivo} hint="Aquí llega el comprobante.">
                    <input {...inputProps('correo', errorCorreoVivo)} type="email" autoComplete="email" placeholder="correo@ejemplo.com" value={f.correo} onChange={(e) => set({ correo: e.target.value })} />
                  </Field>
                  <Field id="celular" label="Teléfono" error={errorCelularVivo}>
                    <input {...inputProps('celular', errorCelularVivo)} inputMode="numeric" autoComplete="tel-national" placeholder="300 123 4567" maxLength={20} value={f.celular.trim() ? f.celular : ''} onChange={(e) => set({ celular: e.target.value })} />
                  </Field>
                </div>
              </>
            )}

            <div className="grid sm:grid-cols-[12rem_1fr] gap-5">
              <Field id="ciudad" label="Ciudad" error={errores.ciudad}>
                <input {...inputProps('ciudad', errores.ciudad)} autoComplete="address-level2" placeholder="Medellín" value={f.ciudad} onChange={(e) => set({ ciudad: e.target.value })} />
              </Field>
              <Field id="direccion" label="Dirección de entrega" error={errores.direccion}>
                <input {...inputProps('direccion', errores.direccion)} autoComplete="street-address" placeholder="Cra. 52 # 14-30" value={f.direccion} onChange={(e) => set({ direccion: e.target.value })} />
              </Field>
            </div>
            <Field id="notas" label="Notas para el asesor (opcional)" hint="Marca, línea y año del vehículo, o lo que quieras aclarar.">
              <textarea {...inputProps('notas')} rows={3} value={f.notas} onChange={(e) => set({ notas: e.target.value })} />
            </Field>
          </fieldset>

          <section className="rounded-xl border border-line bg-paper p-5 flex items-start gap-3">
            <ShieldCheck size={20} className="text-teal-ink shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-sm">
              <p className="font-semibold text-navy">Pasarela de pagos Bold</p>
              <p className="text-muted mt-1">
                Al continuar se abrirá el pago integrado de Bold para elegir tarjeta, PSE, Nequi o Bancolombia sin salir de CarSystem.
              </p>
            </div>
          </section>

          <Consentimiento checked={f.consentimiento} onChange={(v) => set({ consentimiento: v })} error={errores.consentimiento} />

          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className="btn btn-primary" disabled={procesando || !productosConPrecio}>
              {procesando ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Lock size={18} aria-hidden="true" />}
              {estado === 'iniciando' ? 'Abriendo Bold…' : estado === 'verificando' ? 'Verificando pago…' : `Pagar ${cop(total)} con Bold`}
            </button>
            <Link to="/cotizacion" className="btn btn-line"><ArrowLeft size={16} aria-hidden="true" /> Volver al carrito</Link>
          </div>
        </form>

        <Resumen items={items} total={total} porSku={porSku} />
      </div>
    </>
  )
}

function formatearFechaFactura(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat('es-CO', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

export function PagoExitoso() {
  const { id } = useParams()
  const [pedido, setPedido] = useState(null)
  const [error, setError] = useState('')
  const [cargando, setCargando] = useState(true)

  useEffect(() => {
    let active = true
    async function cargar() {
      try {
        const token = sessionStorage.getItem(`carsystem.receipt.${id}`)
        if (!token) throw new Error('No encontramos el comprobante en esta sesión.')
        const response = await apiFetch(`/api/orders/${id}?token=${encodeURIComponent(token)}`)
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error('No se pudo recuperar la factura del pedido.')
        if (active) setPedido(data.pedido)
      } catch (e) {
        if (active) setError(e.message)
      } finally {
        if (active) setCargando(false)
      }
    }
    cargar()
    return () => { active = false }
  }, [id])

  if (cargando) return <div className="wrap py-14">Cargando factura…</div>
  if (!pedido) {
    return (
      <>
        <Cabecera titulo="Factura no disponible">{error || 'No encontramos ese pedido.'}</Cabecera>
        <div className="wrap py-10"><Link to="/catalogo" className="btn btn-dark">Ir al catálogo</Link></div>
      </>
    )
  }

  const metodoLabel = traducirMetodoPago(pedido.payment_method, pedido.bold_payment_method)
  const numeroFactura = `CS-${pedido.id.slice(0, 8).toUpperCase()}`

  return (
    <div className="wrap py-10 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div className="flex items-center gap-3">
          <CheckCircle2 size={36} className="text-ok shrink-0" aria-hidden="true" />
          <div>
            <h1 className="text-2xl md:text-3xl">Pago aprobado</h1>
            <p className="text-sm text-muted">Transacción confirmada por Bold.</p>
          </div>
        </div>
        <button type="button" className="btn btn-dark" onClick={() => window.print()}>
          <Printer size={17} aria-hidden="true" /> Imprimir o guardar PDF
        </button>
      </div>

      <article className="mt-6 bg-white border-2 border-navy rounded-xl overflow-hidden" aria-label={`Factura ${numeroFactura}`}>
        <header className="bg-paper border-b border-line px-6 py-5 flex flex-wrap justify-between gap-6">
          <div className="flex items-start gap-4">
            <img src="/logo.png" alt={empresa.nombre} width="72" height="46" className="h-12 w-auto shrink-0" />
            <div className="text-sm">
              <p className="font-display font-bold text-lg text-navy">{empresa.razonSocial}</p>
              <p className="text-muted">{empresa.sede}</p>
              <p className="text-muted">Tel. {empresa.telefono} · {empresa.correo}</p>
            </div>
          </div>
          <div className="text-sm sm:text-right">
            <p className="text-xs font-semibold text-muted">Comprobante de compra</p>
            <p className="font-display text-2xl font-bold text-navy mono">{numeroFactura}</p>
            <p className="text-muted mt-0.5">{formatearFechaFactura(pedido.created_at)}</p>
            <span className="inline-block mt-2 rounded bg-ok-tint text-ok px-2.5 py-0.5 text-xs font-semibold">
              Pagado
            </span>
          </div>
        </header>

        <div className="grid sm:grid-cols-2 gap-6 px-6 py-5 border-b border-line text-sm">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">Cliente</h2>
            <p className="font-semibold text-navy mt-1">{pedido.full_name}</p>
            <p className="text-muted">{pedido.email}</p>
            {pedido.phone && <p className="text-muted mono">{pedido.phone}</p>}
          </div>
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">Entrega</h2>
            <p className="font-semibold text-navy mt-1">{pedido.delivery_address}</p>
            <p className="text-muted">{pedido.city}</p>
            {pedido.notes && <p className="text-muted mt-1">Notas: {pedido.notes}</p>}
          </div>
        </div>

        <div className="bg-paper border-b border-line px-6 py-3 flex flex-wrap gap-x-8 gap-y-2 text-xs text-muted">
          <span>Pasarela: <strong className="text-ink">Bold</strong></span>
          <span>Medio de pago: <strong className="text-ink">{metodoLabel}</strong></span>
          {pedido.bold_transaction_id && (
            <span>ID transacción: <strong className="text-ink mono">{pedido.bold_transaction_id}</strong></span>
          )}
          <span>Referencia: <strong className="text-ink mono">{pedido.id}</strong></span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-navy bg-white text-xs uppercase text-muted">
              <tr>
                <th className="py-3 px-6">Referencia</th>
                <th className="py-3 px-4">Repuesto</th>
                <th className="py-3 px-4 text-right">Cant.</th>
                <th className="py-3 px-4 text-right">Unitario</th>
                <th className="py-3 px-6 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {pedido.items.map((i) => (
                <tr key={i.sku} className="border-b border-line">
                  <td className="py-3.5 px-6 mono text-xs text-muted whitespace-nowrap">{i.sku}</td>
                  <td className="py-3.5 px-4 font-medium text-navy">{i.name}</td>
                  <td className="py-3.5 px-4 text-right num">{i.quantity}</td>
                  <td className="py-3.5 px-4 text-right num whitespace-nowrap">{cop(i.unit_price_cop)}</td>
                  <td className="py-3.5 px-6 text-right num font-semibold whitespace-nowrap">{cop(i.unit_price_cop * i.quantity)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <footer className="bg-paper px-6 py-5 flex flex-wrap items-baseline justify-between gap-4">
          <p className="text-xs text-muted max-w-md">
            Un asesor de {empresa.nombre} confirmará la compatibilidad con tu vehículo y coordinará el despacho.
          </p>
          <div className="text-right">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted block">Total pagado</span>
            <span className="font-display text-3xl font-bold text-navy num">{cop(pedido.total_cop)}</span>
          </div>
        </footer>
      </article>

      <div className="mt-8 flex flex-wrap gap-3 print:hidden">
        <Link to="/catalogo" className="btn btn-dark">Seguir viendo el catálogo</Link>
        <Link to="/" className="btn btn-line"><MessageCircle size={18} aria-hidden="true" /> Ir al inicio</Link>
      </div>
    </div>
  )
}
