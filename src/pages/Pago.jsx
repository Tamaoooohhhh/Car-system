import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, CreditCard, Landmark, Loader2, Lock, MessageCircle } from 'lucide-react'
import { useQuote } from '../lib/quote.jsx'
import { apiFetch } from '../lib/api.js'
import { cop } from '../lib/format.js'
import { useCatalog } from '../lib/catalog-store.jsx'
import { isValidColombianPhone, isValidEmail, normalizeColombianPhone, normalizeEmail } from '../lib/auth-security.js'
import { Cabecera } from '../components/ui.jsx'
import { Consentimiento, Field, inputProps } from '../components/forms.jsx'

const BANCOS = ['Bancolombia', 'Banco de Bogotá', 'Davivienda', 'BBVA Colombia', 'Banco de Occidente', 'Banco Popular', 'Banco AV Villas', 'Nequi', 'Otro banco']
const SOLO_DIGITOS = (v, max) => v.replace(/\D/g, '').slice(0, max)
const agrupar = (v) => v.replace(/(\d{4})(?=\d)/g, '$1 ')

const FORM_VACIO = {
  nombre: '', tipoCliente: 'individual', correo: '', celular: '', ciudad: '', direccion: '', notas: '',
  metodo: 'tarjeta',
  tarjeta: '', vence: '', cvv: '', titular: '',
  banco: '', personaPse: 'natural',
  consentimiento: false,
}

function validar(f) {
  const e = {}
  if (!f.nombre.trim()) e.nombre = 'Escribe tu nombre completo o la razón social.'
  if (!isValidEmail(f.correo)) e.correo = 'Escribe un correo electrónico válido para enviarte el comprobante.'
  if (!isValidColombianPhone(f.celular)) e.celular = 'Escribe un celular colombiano válido de 10 dígitos que empiece por 3.'
  if (!f.ciudad.trim()) e.ciudad = 'Indica la ciudad.'
  if (!f.direccion.trim()) e.direccion = 'Indica la dirección de entrega.'
  if (f.metodo === 'tarjeta') {
    if (f.tarjeta.length < 15) e.tarjeta = 'El número de tarjeta tiene 15 o 16 dígitos.'
    if (!/^(0[1-9]|1[0-2])\d{2}$/.test(f.vence)) e.vence = 'Usa el formato MM/AA.'
    if (f.cvv.length < 3) e.cvv = 'El código tiene 3 o 4 dígitos.'
    if (!f.titular.trim()) e.titular = 'Escribe el nombre como aparece en la tarjeta.'
  }
  if (f.metodo === 'pse' && !f.banco) e.banco = 'Elige tu banco.'
  if (!f.consentimiento) e.consentimiento = 'Necesitamos tu autorización para tratar tus datos y registrar el pedido.'
  return e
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
              <span><span className="font-medium">{i.qty} × {p.producto}</span><span className="block mono text-xs text-muted">{p.sku} · {p.referencia}</span></span>
              <span className="num font-medium whitespace-nowrap">{p.precioCop === null ? 'Por confirmar' : cop(p.precioCop * i.qty)}</span>
            </li>
          )
        })}
      </ul>
      <div className="flex justify-between items-baseline mt-4">
        <span className="font-semibold">Total</span>
        <span className="font-display text-2xl font-bold num">{cop(total)}</span>
      </div>
      <p className="text-xs text-muted mt-3">Valores de lista del catálogo. Tras el pago, un asesor confirma la compatibilidad con tu vehículo, la disponibilidad y el despacho por WhatsApp.</p>
    </aside>
  )
}

export default function Pago() {
  const q = useQuote()
  const nav = useNavigate()
  const { user } = useOutletContext() || {}
  const cuentaCliente = user?.autenticado && user?.role === 'customer' ? user : null
  const { porSku, loading: cargandoCatalogo, error: errorCatalogo, recargar } = useCatalog()
  const [f, setF] = useState(() => ({
    ...FORM_VACIO,
    nombre: q.datos.nombre || '',
    correo: q.datos.correo || '',
    celular: normalizeColombianPhone(q.datos.telefono || ''),
    consentimiento: q.datos.consentimiento,
  }))
  const [errores, setErrores] = useState({})
  const [errorPedido, setErrorPedido] = useState('')
  const [estado, setEstado] = useState('editando') // editando | procesando | rechazado
  const prefilledAccountRef = useRef('')
  const set = (patch) => setF((s) => ({ ...s, ...patch }))
  const { items } = q

  const errorCorreoVivo = f.correo.trim()
    ? (isValidEmail(f.correo) ? '' : 'Escribe un correo electrónico válido para enviarte el comprobante.')
    : errores.correo
  const errorCelularVivo = f.celular.trim()
    ? (isValidColombianPhone(f.celular) ? '' : 'Escribe un celular colombiano válido de 10 dígitos que empiece por 3.')
    : errores.celular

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

  if (items.length === 0) {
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
    if (itemSinStock) {
      const prod = porSku(itemSinStock.sku)
      err.items = `No hay stock suficiente para ${prod?.producto || itemSinStock.sku} (disponible: ${Math.max(0, prod?.stockDisponible ?? 0)}). Ajusta la cantidad en tu carrito.`
    }
    setErrores(err)
    if (Object.keys(err).length) {
      document.getElementById(Object.keys(err)[0])?.focus()
      return
    }
    setEstado('procesando')
    setErrorPedido('')
    await new Promise((resolve) => window.setTimeout(resolve, 600))
    if (f.metodo === 'tarjeta' && f.tarjeta.endsWith('0002')) { setEstado('rechazado'); return }
    try {
      const response = await apiFetch('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          nombre: f.nombre.trim(),
          tipoCliente: cuentaCliente ? (cuentaCliente.tipo === 'workshop' ? 'workshop' : 'individual') : f.tipoCliente,
          correo: normalizeEmail(f.correo),
          celular: normalizeColombianPhone(f.celular),
          ciudad: f.ciudad.trim(),
          direccion: f.direccion.trim(),
          notas: f.notas.trim(),
          metodo: f.metodo === 'tarjeta' ? 'card' : 'pse',
          ultimosDigitos: f.metodo === 'tarjeta' ? f.tarjeta.slice(-4) : '',
          consentimiento: true,
          items: items.map((item) => ({ sku: item.sku, cantidad: item.qty })),
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error === 'almacenamiento_no_configurado'
        ? 'El almacenamiento de pedidos no está configurado todavía.'
        : data.error === 'sin_stock'
          ? `No hay stock suficiente para ${data.producto || 'una referencia'} (disponible: ${data.disponible ?? 0}). Ajusta la cantidad en tu carrito.`
          : data.error === 'pago_rechazado'
            ? 'El pago fue rechazado. Verifica los datos o elige otro método.'
            : 'No se pudo registrar el pedido. Inténtalo nuevamente.')
      sessionStorage.setItem(`carsystem.receipt.${data.id}`, data.receiptToken)
      q.limpiar()
      nav(`/pago/exito/${data.id}`, { replace: true })
    } catch (error) {
      setEstado('editando')
      setErrorPedido(error.message)
    }
  }

  const procesando = estado === 'procesando'

  return (
    <>
      <Cabecera titulo="Pagar">Completa tus datos y elige cómo pagar. También puedes <Link to="/cotizacion" className="link">revisar tu carrito</Link>.</Cabecera>
      <div className="wrap py-10 grid gap-10 lg:grid-cols-[1.15fr_0.85fr]">
        <form className="grid gap-8" onSubmit={pagar} noValidate>
          {(cargandoCatalogo || errorCatalogo || !productosConPrecio) && <div className="rounded-lg border border-line bg-white p-4 text-sm" role={errorCatalogo ? 'alert' : 'status'}>
            <p>{cargandoCatalogo ? 'Consultando los precios vigentes del catálogo…' : errorCatalogo || 'Alguna referencia no tiene un precio vigente en el catálogo. El pedido no se puede cobrar hasta confirmarlo.'}</p>
            {errorCatalogo && <button type="button" className="btn btn-line btn-sm mt-3" onClick={recargar}>Intentar de nuevo</button>}
          </div>}
          {errores.items && <p className="text-sm text-bad" role="alert">{errores.items}</p>}
          <fieldset className="grid gap-5">
            <legend className="text-2xl font-display font-bold mb-1">Tus datos</legend>
            <Field id="nombre" label="Nombre completo o razón social" error={errores.nombre}>
              <input {...inputProps('nombre', errores.nombre)} autoComplete="name" value={f.nombre} onChange={(e) => set({ nombre: e.target.value })} />
            </Field>
            {!cuentaCliente && (
              <Field id="tipoCliente" label="Tipo de cliente">
                <select {...inputProps('tipoCliente')} value={f.tipoCliente} onChange={(e) => set({ tipoCliente: e.target.value })}>
                  <option value="individual">Particular</option><option value="workshop">Taller</option>
                </select>
              </Field>
            )}
            <div className="grid sm:grid-cols-2 gap-5">
              <Field id="correo" label="Correo electrónico" error={errorCorreoVivo} hint="Aquí llega el comprobante.">
                <input {...inputProps('correo', errorCorreoVivo)} type="email" autoComplete="email" value={f.correo} onChange={(e) => set({ correo: e.target.value })} />
              </Field>
              <Field id="celular" label="Celular (WhatsApp)" error={errorCelularVivo} hint="Por aquí te escribe el asesor.">
                <input {...inputProps('celular', errorCelularVivo)} inputMode="numeric" autoComplete="tel-national" placeholder="3001234567" maxLength={20} value={f.celular} onChange={(e) => set({ celular: e.target.value })} />
              </Field>
            </div>
            <div className="grid sm:grid-cols-[12rem_1fr] gap-5">
              <Field id="ciudad" label="Ciudad" error={errores.ciudad}>
                <input {...inputProps('ciudad', errores.ciudad)} autoComplete="address-level2" placeholder="Medellín" value={f.ciudad} onChange={(e) => set({ ciudad: e.target.value })} />
              </Field>
              <Field id="direccion" label="Dirección de entrega" error={errores.direccion}>
                <input {...inputProps('direccion', errores.direccion)} autoComplete="street-address" value={f.direccion} onChange={(e) => set({ direccion: e.target.value })} />
              </Field>
            </div>
            <Field id="notas" label="Notas para el asesor (opcional)" hint="Marca, línea y año del vehículo, o lo que quieras aclarar.">
              <textarea {...inputProps('notas')} rows={3} value={f.notas} onChange={(e) => set({ notas: e.target.value })} />
            </Field>
          </fieldset>

          <fieldset className="grid gap-5">
            <legend className="text-2xl font-display font-bold mb-1">Método de pago</legend>
            <div className="grid sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Método de pago">
              {[
                { id: 'tarjeta', t: 'Tarjeta crédito o débito', Icon: CreditCard },
                { id: 'pse', t: 'PSE, débito desde tu banco', Icon: Landmark },
              ].map(({ id, t, Icon }) => (
                <label key={id} className={`flex items-center gap-3 border rounded-lg px-4 py-3 cursor-pointer ${f.metodo === id ? 'border-navy bg-teal-tint' : 'border-[#9db0c0] bg-white'}`}>
                  <input type="radio" name="metodo" className="accent-[#07325a] size-4" checked={f.metodo === id} onChange={() => set({ metodo: id })} />
                  <Icon size={20} className="text-teal-ink" aria-hidden="true" />
                  <span className="font-medium text-sm">{t}</span>
                </label>
              ))}
            </div>

            {f.metodo === 'tarjeta' ? (
              <div className="grid gap-5">
                <Field id="tarjeta" label="Número de tarjeta" error={errores.tarjeta}>
                  <input {...inputProps('tarjeta', errores.tarjeta)} className="input mono" inputMode="numeric" autoComplete="off" placeholder="0000 0000 0000 0000" value={agrupar(f.tarjeta)} onChange={(e) => set({ tarjeta: SOLO_DIGITOS(e.target.value, 16) })} />
                </Field>
                <div className="grid grid-cols-2 gap-5">
                  <Field id="vence" label="Vence (MM/AA)" error={errores.vence}>
                    <input {...inputProps('vence', errores.vence)} className="input mono" inputMode="numeric" autoComplete="off" placeholder="08/29" value={f.vence.length > 2 ? `${f.vence.slice(0, 2)}/${f.vence.slice(2)}` : f.vence} onChange={(e) => set({ vence: SOLO_DIGITOS(e.target.value, 4) })} />
                  </Field>
                  <Field id="cvv" label="Código de seguridad" error={errores.cvv}>
                    <input {...inputProps('cvv', errores.cvv)} className="input mono" inputMode="numeric" autoComplete="off" type="password" value={f.cvv} onChange={(e) => set({ cvv: SOLO_DIGITOS(e.target.value, 4) })} />
                  </Field>
                </div>
                <Field id="titular" label="Nombre del titular" error={errores.titular}>
                  <input {...inputProps('titular', errores.titular)} autoComplete="off" value={f.titular} onChange={(e) => set({ titular: e.target.value })} />
                </Field>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 gap-5">
                <Field id="personaPse" label="Tipo de persona">
                  <select {...inputProps('personaPse')} value={f.personaPse} onChange={(e) => set({ personaPse: e.target.value })}>
                    <option value="natural">Persona natural</option><option value="juridica">Persona jurídica</option>
                  </select>
                </Field>
                <Field id="banco" label="Banco" error={errores.banco}>
                  <select {...inputProps('banco', errores.banco)} value={f.banco} onChange={(e) => set({ banco: e.target.value })}>
                    <option value="">Selecciona…</option>
                    {BANCOS.map((b) => <option key={b}>{b}</option>)}
                  </select>
                </Field>
              </div>
            )}
          </fieldset>

          <Consentimiento checked={f.consentimiento} onChange={(v) => set({ consentimiento: v })} error={errores.consentimiento} />

          {estado === 'rechazado' && (
            <p className="text-sm bg-bad-tint text-bad rounded-md px-4 py-3" role="alert">
              El pago fue rechazado (simulación). Prueba con otro número de tarjeta o elige PSE.
            </p>
          )}
          {errorPedido && <p className="text-sm bg-bad-tint text-bad rounded-md px-4 py-3" role="alert">{errorPedido}</p>}

          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className="btn btn-primary" disabled={procesando || !productosConPrecio}>
              {procesando ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Lock size={18} aria-hidden="true" />}
              {procesando ? 'Procesando el pago…' : `Pagar ${cop(total)}`}
            </button>
            <Link to="/cotizacion" className="btn btn-line"><ArrowLeft size={16} aria-hidden="true" /> Volver al carrito</Link>
          </div>
        </form>

        <Resumen items={items} total={total} porSku={porSku} />
      </div>
    </>
  )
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
        if (!response.ok) throw new Error('No se pudo recuperar el pedido.')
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

  if (cargando) return <div className="wrap py-14">Cargando comprobante…</div>
  if (!pedido) {
    return (
      <>
        <Cabecera titulo="Pedido no disponible">{error || 'No encontramos ese pedido.'}</Cabecera>
        <div className="wrap py-10"><Link to="/catalogo" className="btn btn-dark">Ir al catálogo</Link></div>
      </>
    )
  }

  return (
    <div className="wrap py-14 max-w-3xl">
      <div className="flex items-center gap-4">
        <CheckCircle2 size={44} className="text-ok shrink-0" aria-hidden="true" />
        <div>
          <h1 className="text-3xl md:text-4xl">¡Compra exitosa!</h1>
          <p className="text-muted mt-1">Pago simulado aprobado. No se cobró nada real.</p>
        </div>
      </div>

      <div className="mt-8 bg-paper border border-line rounded-xl p-6 grid gap-6">
        <dl className="grid sm:grid-cols-3 gap-4 text-sm">
          <div><dt className="text-muted font-semibold">Número de pedido</dt><dd className="mono font-medium mt-0.5">{pedido.id}</dd></div>
          <div><dt className="text-muted font-semibold">Método</dt><dd className="font-medium mt-0.5">{pedido.payment_method === 'card' ? 'Tarjeta' : 'PSE'} · Simulado</dd></div>
          <div><dt className="text-muted font-semibold">Total pagado</dt><dd className="font-display text-xl font-bold num mt-0.5">{cop(pedido.total_cop)}</dd></div>
        </dl>
        <ul className="border-t border-navy">
          {pedido.items.map((i) => (
            <li key={i.sku} className="py-3 border-b border-line flex justify-between gap-4 text-sm">
              <span><span className="font-medium">{i.quantity} × {i.name}</span><span className="block mono text-xs text-muted">{i.sku}</span></span>
              <span className="num">{cop(i.unit_price_cop * i.quantity)}</span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted">Pedido registrado para <strong className="text-ink">{pedido.full_name}</strong>. Dirección de entrega: {pedido.delivery_address}, {pedido.city}.</p>
      </div>

      <section className="mt-10" aria-labelledby="sigue-h">
        <h2 id="sigue-h" className="text-2xl">Qué sigue</h2>
        <p className="mt-4 text-muted">El pago de este sitio es simulado. El pedido ya está registrado y aparecerá en el dashboard de asesores.</p>
      </section>

      <div className="mt-10 flex flex-wrap gap-3">
        <Link to="/catalogo" className="btn btn-dark">Seguir viendo el catálogo</Link>
        <Link to="/" className="btn btn-line"><MessageCircle size={18} aria-hidden="true" /> Ir al inicio</Link>
      </div>
    </div>
  )
}
