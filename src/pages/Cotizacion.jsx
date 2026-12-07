import { useEffect, useRef, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { CreditCard, Minus, Plus, Trash2 } from 'lucide-react'
import { useQuote } from '../lib/quote.jsx'
import { useCatalog } from '../lib/catalog-store.jsx'
import { cop } from '../lib/format.js'
import { enviarSolicitud } from '../lib/requests.js'
import { isValidColombianPhone, isValidEmail, normalizeColombianPhone, normalizeEmail } from '../lib/auth-security.js'
import { Cabecera, ImagenProducto } from '../components/ui.jsx'
import { Consentimiento, Envio, Field, inputProps } from '../components/forms.jsx'

export function validarDatos(d, { exigirVehiculo = true, exigirTipo = true } = {}) {
  const e = {}
  if (!d.nombre.trim()) e.nombre = 'Escribe tu nombre para que el asesor sepa con quién hablar.'
  if (exigirTipo && !d.tipo) e.tipo = 'Cuéntanos si eres taller o propietario de un vehículo.'
  if (exigirVehiculo && !d.placa.trim() && (!d.marca.trim() || !d.linea.trim())) e.marca = 'Indica la marca y línea del vehículo o la placa.'
  if (!d.telefono.trim()) e.telefono = 'Escribe un celular de Colombia (10 dígitos, empieza por 3).'
  else if (!isValidColombianPhone(d.telefono)) e.telefono = 'Escribe un celular colombiano válido de 10 dígitos que empiece por 3.'
  if (!d.correo.trim()) e.correo = 'Escribe tu correo electrónico.'
  else if (!isValidEmail(d.correo)) e.correo = 'Escribe un correo electrónico válido.'
  if (!d.consentimiento) e.consentimiento = 'Necesitamos tu autorización para tratar tus datos y atender la solicitud.'
  return e
}

export function CamposCliente({ datos, set, errores, notasLabel = 'Notas para el asesor (opcional)', ocultarTipo = false }) {
  const errorTelefono = datos.telefono.trim()
    ? (isValidColombianPhone(datos.telefono) ? '' : 'Escribe un celular colombiano válido de 10 dígitos que empiece por 3.')
    : errores.telefono
  const errorCorreo = datos.correo.trim()
    ? (isValidEmail(datos.correo) ? '' : 'Escribe un correo electrónico válido.')
    : errores.correo

  return (
    <div className="grid gap-5">
      <div className={`grid gap-5 ${ocultarTipo ? '' : 'sm:grid-cols-2'}`}>
        <Field id="nombre" label="Nombre" error={errores.nombre}>
          <input {...inputProps('nombre', errores.nombre)} autoComplete="name" value={datos.nombre} onChange={(e) => set({ nombre: e.target.value })} />
        </Field>
        {!ocultarTipo && (
          <Field id="tipo" label="Soy" error={errores.tipo}>
            <select {...inputProps('tipo', errores.tipo)} value={datos.tipo} onChange={(e) => set({ tipo: e.target.value })}>
              <option value="">Selecciona…</option>
              <option value="taller">Taller mecánico</option>
              <option value="particular">Propietario de un vehículo</option>
            </select>
          </Field>
        )}
      </div>
      <div className="grid sm:grid-cols-2 gap-5">
        <Field id="telefono" label="Teléfono" error={errorTelefono}>
          <input {...inputProps('telefono', errorTelefono)} type="tel" inputMode="numeric" autoComplete="tel" placeholder="300 123 4567" maxLength={20} value={datos.telefono.trim() ? datos.telefono : ''} onChange={(e) => set({ telefono: e.target.value })} />
        </Field>
        <Field id="correo" label="Correo electrónico" error={errorCorreo}>
          <input {...inputProps('correo', errorCorreo)} type="email" autoComplete="email" placeholder="correo@ejemplo.com" maxLength={254} value={datos.correo} onChange={(e) => set({ correo: e.target.value })} />
        </Field>
      </div>
      <fieldset className="grid gap-5">
        <legend className="label">Vehículo</legend>
        <div className="grid sm:grid-cols-4 gap-4">
          <Field id="marca" label="Marca" error={errores.marca}>
            <input {...inputProps('marca', errores.marca)} placeholder="Renault" value={datos.marca} onChange={(e) => set({ marca: e.target.value })} />
          </Field>
          <Field id="linea" label="Línea">
            <input {...inputProps('linea')} placeholder="Sandero" value={datos.linea} onChange={(e) => set({ linea: e.target.value })} />
          </Field>
          <Field id="anio" label="Año">
            <input {...inputProps('anio')} inputMode="numeric" maxLength={4} placeholder="2016" value={datos.anio} onChange={(e) => set({ anio: e.target.value.replace(/\D/g, '') })} />
          </Field>
          <Field id="placa" label="Placa (opcional)">
            <input {...inputProps('placa')} placeholder="ABC123" maxLength={7} value={datos.placa} onChange={(e) => set({ placa: e.target.value.toUpperCase() })} />
          </Field>
        </div>
      </fieldset>
      <Field id="notas" label={notasLabel}>
        <textarea {...inputProps('notas')} rows={3} value={datos.notas} onChange={(e) => set({ notas: e.target.value })} />
      </Field>
    </div>
  )
}

export default function Cotizacion() {
  const q = useQuote()
  const { user } = useOutletContext() || {}
  const cuentaCliente = user?.autenticado && user?.role === 'customer' ? user : null
  const tipoCuenta = cuentaCliente ? (cuentaCliente.tipo === 'workshop' ? 'taller' : 'particular') : ''
  const { porSku, loading: cargandoCatalogo, error: errorCatalogo, recargar } = useCatalog()
  const [errores, setErrores] = useState({})
  const [avisoStock, setAvisoStock] = useState({})
  const prefilledAccountRef = useRef('')
  const { items, datos } = q

  useEffect(() => {
    if (!cuentaCliente) {
      prefilledAccountRef.current = ''
      return
    }
    if (prefilledAccountRef.current === cuentaCliente.id) return
    prefilledAccountRef.current = cuentaCliente.id
    const patch = { tipo: tipoCuenta }
    if (!datos.nombre.trim() && cuentaCliente.nombre) patch.nombre = cuentaCliente.nombre
    if (!datos.telefono.trim() && cuentaCliente.telefono) patch.telefono = cuentaCliente.telefono
    if (!datos.correo.trim() && cuentaCliente.email) patch.correo = cuentaCliente.email
    q.datosSet(patch)
  }, [cuentaCliente, tipoCuenta])

  const enviar = async () => {
    const tipoFinal = cuentaCliente ? cuentaCliente.tipo : (datos.tipo === 'taller' ? 'workshop' : 'individual')
    const resultado = await enviarSolicitud('/api/solicitudes/cotizacion', {
      nombre: datos.nombre,
      tipoCliente: tipoFinal,
      telefono: normalizeColombianPhone(datos.telefono),
      correo: normalizeEmail(datos.correo),
      marca: datos.marca,
      linea: datos.linea,
      anio: datos.anio,
      placa: datos.placa,
      items: items.map((item) => ({ sku: item.sku, cantidad: item.qty })),
      notas: datos.notas,
      consentimiento: datos.consentimiento,
      origen: q.origen,
    })
    q.datosSet({ consentimiento: false })
    return resultado
  }

  const validar = () => {
    const e = validarDatos(datos, { exigirTipo: !cuentaCliente })
    if (items.length === 0 && !datos.notas.trim()) e.items = 'Agrega al menos una referencia o describe en las notas lo que necesitas.'
    if (!cargandoCatalogo && items.some((item) => !porSku(item.sku))) {
      e.items = 'Una referencia ya no está en el catálogo. Actualiza el catálogo antes de enviar.'
    } else if (!cargandoCatalogo) {
      const sinStock = items.find((item) => {
        const p = porSku(item.sku)
        return p && typeof p.stockDisponible === 'number' && item.qty > p.stockDisponible
      })
      if (sinStock) {
        const p = porSku(sinStock.sku)
        e.items = `No hay stock suficiente para ${p.producto} (disponible: ${Math.max(0, p.stockDisponible)}). Ajusta la cantidad.`
      }
    }
    setErrores(e)
    return Object.keys(e).length === 0
  }

  return (
    <>
      <Cabecera titulo="Mi carrito">
        Revisa los repuestos que agregaste y continúa para solicitar una cotización con precio, disponibilidad y plazo confirmados.
      </Cabecera>
      <div className="wrap py-10 grid gap-12 lg:grid-cols-[1.1fr_0.9fr]">
        <div>
          <h2 className="text-2xl">Repuestos</h2>
          {errorCatalogo && <div className="mt-4 rounded-lg border border-line bg-white p-4 text-sm" role="alert">
            <p>{errorCatalogo} No se validarán productos usando datos locales.</p>
            <button type="button" className="btn btn-line btn-sm mt-3" onClick={recargar}>Intentar de nuevo</button>
          </div>}
          {cargandoCatalogo && <p className="mt-4 text-sm text-muted" role="status">Validando el catálogo…</p>}
          {items.length === 0 ? (
            <div className="mt-4 border border-dashed border-[#9db0c0] rounded-lg p-8 text-center">
              <p className="font-medium">Tu lista está vacía.</p>
              <p className="text-sm text-muted mt-1">Agrega referencias desde el catálogo o describe en las notas lo que necesitas.</p>
              <Link to="/catalogo" className="btn btn-dark mt-5">Ir al catálogo</Link>
            </div>
          ) : (
            <ul className="mt-4 border-t border-navy">
              {items.map((i) => {
                const p = porSku(i.sku)
                if (!p) return <li key={i.sku} className="py-4 border-b border-line text-sm text-bad">{i.qty} × {i.sku}: no disponible en el catálogo actual.</li>
                const maxStock = typeof p.stockDisponible === 'number' ? Math.max(0, p.stockDisponible) : null
                const quitarUnidad = () => {
                  setAvisoStock((prev) => ({ ...prev, [i.sku]: '' }))
                  q.cantidad(i.sku, i.qty - 1)
                }
                const sumarUnidad = () => {
                  if (maxStock !== null && i.qty >= maxStock) {
                    setAvisoStock((prev) => ({
                      ...prev,
                      [i.sku]: maxStock === 0
                        ? 'No hay stock disponible para este producto.'
                        : `No hay más stock disponible (máximo ${maxStock} ${maxStock === 1 ? 'unidad' : 'unidades'}).`,
                    }))
                    return
                  }
                  setAvisoStock((prev) => ({ ...prev, [i.sku]: '' }))
                  q.cantidad(i.sku, i.qty + 1)
                }
                return (
                  <li key={i.sku} className="flex flex-wrap items-center gap-4 py-4 border-b border-line">
                    <ImagenProducto p={p} className="w-20 shrink-0 rounded-md" iconSize={20} />
                    <div className="grow min-w-[12rem]">
                      <Link to={`/catalogo/${p.sku}`} className="font-semibold hover:underline">{p.producto}</Link>
                      <p className="text-xs text-muted mono">{p.sku} · {p.referencia}</p>
                      <p className="mt-1 text-sm font-medium num">
                        {Number.isSafeInteger(p.precioCop) && p.precioCop > 0
                          ? `${cop(p.precioCop)} c/u · Subtotal ${cop(p.precioCop * i.qty)}`
                          : 'Precio por confirmar en cotización'}
                      </p>
                      {maxStock !== null && i.qty > maxStock && (
                        <p className="mt-1 text-xs font-medium text-bad" role="alert">
                          No hay stock suficiente (disponible: {maxStock}).
                        </p>
                      )}
                      {avisoStock[i.sku] && (
                        <p className="mt-1 text-xs font-medium text-bad" role="alert">{avisoStock[i.sku]}</p>
                      )}
                    </div>
                    <div className="flex items-center border border-[#9db0c0] rounded-md" role="group" aria-label={`Cantidad de ${p.producto}`}>
                      <button type="button" className="size-10 grid place-items-center hover:bg-paper rounded-l-md" onClick={quitarUnidad} aria-label="Quitar una unidad"><Minus size={16} aria-hidden="true" /></button>
                      <span className="w-10 text-center mono" aria-live="polite">{i.qty}</span>
                      <button type="button" className="size-10 grid place-items-center hover:bg-paper rounded-r-md" onClick={sumarUnidad} aria-label="Agregar una unidad"><Plus size={16} aria-hidden="true" /></button>
                    </div>
                    <button type="button" className="btn btn-sm btn-line" onClick={() => q.quitar(i.sku)} aria-label={`Quitar ${p.producto}`}><Trash2 size={15} aria-hidden="true" /></button>
                  </li>
                )
              })}
            </ul>
          )}
          {errores.items && <p className="err" role="alert">{errores.items}</p>}
          <p className="mt-4 text-sm text-muted">¿Falta algo? <Link to="/pieza-especifica" className="link">Agrega una pieza específica</Link>.</p>
        </div>

        <form className="grid gap-6 bg-paper border border-line rounded-xl p-6 md:p-8 self-start" onSubmit={(e) => e.preventDefault()} noValidate>
          <h2 className="text-2xl">Tus datos</h2>
          <CamposCliente datos={datos} set={q.datosSet} errores={errores} ocultarTipo={Boolean(cuentaCliente)} />
          <Consentimiento checked={datos.consentimiento} onChange={(v) => q.datosSet({ consentimiento: v })} error={errores.consentimiento} />
          <div>
            <p className="text-sm text-muted">Al enviar, tu solicitud quedará guardada para que CarSystem prepare una cotización. El precio, la disponibilidad y el plazo se confirman en esa cotización.</p>
          </div>
          <Envio
            onEnviar={enviar}
            onValidar={validar}
            ocultarConfirmacion
            onEnviado={(resultado) => {
              window.dispatchEvent(new CustomEvent('carsystem:quote-sent', {
                detail: {
                  id: resultado.id,
                  nombre: datos.nombre.trim(),
                  itemsCount: items.length,
                  sheetsSync: resultado.sheetsSync,
                },
              }))
            }}
            etiqueta="Enviar solicitud de cotización"
          />
          {items.length > 0 && (
            <div className="border-t border-line pt-5">
              <p className="text-sm text-muted mb-3">¿Ya sabes lo que necesitas? Paga en línea sin esperar la cotización.</p>
              <Link to="/pago" className="btn btn-dark"><CreditCard size={18} aria-hidden="true" /> Pagar en línea</Link>
            </div>
          )}
        </form>
      </div>
    </>
  )
}
