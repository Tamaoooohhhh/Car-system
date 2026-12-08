import { Link } from 'react-router-dom'
import { ArrowRight, Check, Cog, Disc3, Filter, MoveVertical, Plus, Thermometer, X, Zap } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useQuote } from '../lib/quote.jsx'
import { useCatalog } from '../lib/catalog-store.jsx'
import { empresa } from '../config/empresa'
import { cop } from '../lib/format.js'

export const ICONO_CATEGORIA = {
  Frenos: Disc3,
  Motor: Cog,
  Suspensión: MoveVertical,
  Eléctrico: Zap,
  Refrigeración: Thermometer,
  Filtros: Filter,
}

export function IconoCategoria({ categoria, size = 22 }) {
  const I = ICONO_CATEGORIA[categoria] || Cog
  return <I size={size} strokeWidth={1.75} aria-hidden="true" />
}

function normalizarUrlImagen(raw) {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed || /[\r\n\t"'<>]/.test(trimmed)) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null
    return parsed.toString()
  } catch {
    return null
  }
}

export function urlsImagenes(p) {
  if (!p) return []
  if (Array.isArray(p.imagenes)) return p.imagenes.map(normalizarUrlImagen).filter(Boolean)
  const raw = typeof p.imagenUrl === 'string'
    ? p.imagenUrl
    : (typeof p.imageUrl === 'string' ? p.imageUrl : (typeof p.image_url === 'string' ? p.image_url : ''))
  if (!raw) return []
  return raw.split(/[\|\n]+/).map(normalizarUrlImagen).filter(Boolean)
}

export function ImagenProducto({ p, className = '', iconSize = 32 }) {
  const urls = urlsImagenes(p)
  const [fallidas, setFallidas] = useState([])
  const visibles = urls.filter((url) => !fallidas.includes(url))
  const [indice, setIndice] = useState(0)

  useEffect(() => {
    setFallidas([])
    setIndice(0)
  }, [p?.sku, p?.imagenUrl, p?.imageUrl, p?.image_url])

  useEffect(() => {
    if (visibles.length <= 1) return undefined
    const timer = window.setInterval(() => {
      setIndice((prev) => (prev + 1) % visibles.length)
    }, 3000)
    return () => window.clearInterval(timer)
  }, [visibles.length])

  const activa = visibles.length ? indice % visibles.length : 0

  return (
    <div className={`relative w-full overflow-hidden rounded-lg bg-teal-tint ${className}`}>
      <div className="aspect-video relative w-full">
        {visibles.length > 0 ? (
          visibles.map((url, index) => (
            <img
              key={url}
              src={url}
              alt={index === activa ? p.producto : ''}
              loading="eager"
              decoding="async"
              aria-hidden={index !== activa}
              className={`absolute inset-0 size-full object-cover transition-opacity duration-500 ease-in-out ${index === activa ? 'z-10 opacity-100' : 'z-0 opacity-0 pointer-events-none'}`}
              onError={() => setFallidas((prev) => (prev.includes(url) ? prev : [...prev, url]))}
            />
          ))
        ) : (
          <div className="grid size-full place-items-center text-teal-ink">
            <IconoCategoria categoria={p?.categoria} size={iconSize} />
          </div>
        )}
      </div>
    </div>
  )
}

export function GaleriaProducto({ p }) {
  const urls = urlsImagenes(p)
  const [fallidas, setFallidas] = useState([])
  const visibles = urls.filter((url) => !fallidas.includes(url))
  const [activa, setActiva] = useState(0)

  useEffect(() => {
    setFallidas([])
    setActiva(0)
  }, [p?.sku, p?.imagenUrl, p?.imageUrl, p?.image_url])

  const indiceActivo = visibles.length ? activa % visibles.length : 0

  return (
    <div>
      <div className="relative w-full overflow-hidden rounded-xl border border-line bg-teal-tint">
        <div className="aspect-video relative w-full">
          {visibles.length > 0 ? (
            visibles.map((url, index) => (
              <img
                key={url}
                src={url}
                alt={index === indiceActivo ? `${p.producto} — vista ${index + 1}` : ''}
                loading="eager"
                decoding="async"
                aria-hidden={index !== indiceActivo}
                className={`absolute inset-0 size-full object-cover transition-opacity duration-300 ease-in-out ${index === indiceActivo ? 'z-10 opacity-100' : 'z-0 opacity-0 pointer-events-none'}`}
                onError={() => setFallidas((prev) => (prev.includes(url) ? prev : [...prev, url]))}
              />
            ))
          ) : (
            <div className="grid size-full place-items-center text-teal-ink">
              <IconoCategoria categoria={p.categoria} size={64} />
            </div>
          )}
        </div>
      </div>
      {visibles.length > 1 && (
        <div className="mt-3 flex gap-2" role="group" aria-label="Vistas del producto">
          {visibles.map((url, index) => (
            <button
              key={url}
              type="button"
              onClick={() => setActiva(index)}
              aria-pressed={index === indiceActivo}
              aria-label={`Vista ${index + 1}`}
              className={`w-20 overflow-hidden rounded-md border transition ${index === indiceActivo ? 'border-teal-ink ring-2 ring-teal-ink/25' : 'border-line opacity-70 hover:opacity-100'}`}
            >
              <div className="aspect-video w-full">
                <img src={url} alt="" loading="eager" decoding="async" className="size-full object-cover" />
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function BotonAgregar({ sku, small }) {
  const q = useQuote()
  const catalog = useCatalog()
  const product = catalog?.porSku?.(sku)
  const dentro = q.tiene(sku)
  const sinStock = !dentro && typeof product?.stockDisponible === 'number' && product.stockDisponible <= 0
  const [avisoSinStock, setAvisoSinStock] = useState(false)

  useEffect(() => {
    if (!sinStock && avisoSinStock) setAvisoSinStock(false)
  }, [sinStock, avisoSinStock])

  const pulsar = () => {
    if (dentro) {
      q.quitar(sku)
      return
    }
    if (sinStock) {
      setAvisoSinStock(true)
      return
    }
    q.agregar(sku)
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        className={`btn ${dentro || sinStock ? 'btn-line' : 'btn-dark'} ${small ? 'btn-sm' : ''}`}
        onClick={pulsar}
        aria-pressed={dentro}
      >
        {dentro ? <Check size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
        {dentro ? 'En tu carrito' : sinStock ? 'Sin stock' : 'Agregar al carrito'}
      </button>
      {avisoSinStock && <span className="text-xs font-medium text-bad" role="alert">No hay stock disponible.</span>}
    </div>
  )
}

export function TarjetaProducto({ p, nota }) {
  const urls = urlsImagenes(p)
  return (
    <article className="lift group relative bg-white border border-line rounded-lg overflow-hidden flex flex-col">
      <ImagenProducto p={p} className="rounded-b-none" />
      <div className="flex flex-col gap-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <span className="mono text-xs text-muted pt-1">{p.sku}</span>
        </div>
        <div>
          <h3 className="text-lg leading-tight">
            <Link to={`/catalogo/${p.sku}`} className="hover:text-teal-ink hover:underline after:absolute after:inset-0">
              {p.producto}
            </Link>
          </h3>
          <p className="text-sm text-muted mt-1">{p.marca} · <span className="mono">{p.referencia}</span></p>
        </div>
        <p className="text-sm text-muted">{p.descripcion || p.especificacion}</p>
        {nota && <p className="text-xs font-medium text-teal-ink">{nota}</p>}
        <div className="mt-auto flex items-center justify-between gap-2 pt-2 relative z-10">
          <span className="chip chip-neutral">{p.garantiaMeses === null ? 'Garantía por confirmar' : `Garantía ${p.garantiaMeses} meses`}</span>
          <BotonAgregar sku={p.sku} small />
        </div>
        <p className="border-t border-line pt-3 font-semibold">{p.precioCop === null ? 'Precio por confirmar' : cop(p.precioCop)}</p>
      </div>
    </article>
  )
}

export function BloquePieza({ compacto = false, texto }) {
  return (
    <section className="bg-navy text-white rounded-xl" aria-labelledby="pieza-h">
      <div className={`grid gap-6 items-center ${compacto ? 'p-7 md:grid-cols-[1fr_auto]' : 'p-9 md:p-12 md:grid-cols-[1fr_auto]'}`}>
        <div>
          <h2 id="pieza-h" className={`${compacto ? 'text-2xl' : 'text-3xl md:text-4xl'} font-extrabold`}>
            ¿Necesitas un artículo en específico?
          </h2>
          <p className="mt-3 text-white/85 max-w-[58ch]">
            {texto || 'Si no lo ves en la lista, escríbenos. Un asesor lo consulta con los proveedores y te cotiza, con precio y plazo confirmados.'}
          </p>
        </div>
        <Link to="/pieza-especifica" className="btn btn-primary w-full md:w-auto">
          Escríbenos <ArrowRight size={18} aria-hidden="true" />
        </Link>
      </div>
    </section>
  )
}

export function Contacto({ campo, etiqueta }) {
  const v = empresa[campo]
  return (
    <span>
      {etiqueta}: {v ? <strong>{v}</strong> : <em className="text-muted">por confirmar</em>}
    </span>
  )
}

export function Cabecera({ titulo, children, cola }) {
  return (
    <div className="bg-paper border-b border-line">
      <div className="wrap py-12 md:py-16 grid gap-4 md:grid-cols-[1fr_auto] items-end">
        <div>
          <h1 className="text-4xl md:text-5xl">{titulo}</h1>
          {children && <p className="mt-4 text-lg text-muted max-w-[62ch]">{children}</p>}
        </div>
        {cola}
      </div>
    </div>
  )
}

export function ConfirmarModal({ abierto, titulo = 'Confirmar acción', mensaje, textoConfirmar = 'Confirmar', textoCancelar = 'Cancelar', peligroso = false, onConfirmar, onCancelar }) {
  useEffect(() => {
    if (!abierto) return undefined
    const onKey = (event) => { if (event.key === 'Escape') onCancelar() }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [abierto, onCancelar])

  if (!abierto) return null
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-navy/40 p-4" role="dialog" aria-modal="true" aria-labelledby="modal-confirmar-titulo" onClick={(e) => { if (e.target === e.currentTarget) onCancelar() }}>
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-navy bg-white shadow-lg">
        <div className="flex items-center justify-between gap-4 border-b border-line bg-paper px-5 py-3.5">
          <h3 id="modal-confirmar-titulo" className="text-base font-bold text-navy">{titulo}</h3>
          <button type="button" className="rounded-md p-1.5 text-muted hover:bg-white hover:text-navy" onClick={onCancelar} aria-label="Cerrar">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="px-5 py-4 text-sm text-ink">{mensaje}</div>
        <div className="flex justify-end gap-2 border-t border-line bg-paper px-5 py-3.5">
          <button type="button" className="btn btn-sm btn-line" onClick={onCancelar}>{textoCancelar}</button>
          <button
            type="button"
            autoFocus
            className={`btn btn-sm ${peligroso ? 'bg-bad text-white hover:bg-bad/85' : 'btn-primary'}`}
            onClick={onConfirmar}
          >
            {textoConfirmar}
          </button>
        </div>
      </div>
    </div>
  )
}
