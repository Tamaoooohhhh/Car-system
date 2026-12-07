import { Link } from 'react-router-dom'
import { ArrowRight, Check, Cog, Disc3, Filter, MoveVertical, Plus, Thermometer, Zap } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useQuote } from '../lib/quote.jsx'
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

function ImagenConRespaldo({ src, alt, className = '', alFallar }) {
  const [fallo, setFallo] = useState(false)
  useEffect(() => { setFallo(false) }, [src])
  if (!src || fallo) return null
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      className={className}
      onError={() => { setFallo(true); alFallar?.() }}
    />
  )
}

export function ImagenProducto({ p, className = '' }) {
  const [url] = urlsImagenes(p)
  return (
    <div className={`relative w-full overflow-hidden rounded-lg bg-teal-tint ${className}`}>
      <div className="aspect-video w-full">
        <ImagenConRespaldo
          src={url}
          alt={p.producto}
          className="size-full object-cover"
          alFallar={() => {}}
        />
      </div>
      <span className="pointer-events-none absolute left-3 top-3 grid place-items-center size-9 rounded-md bg-white/85 text-teal-ink shadow-sm">
        <IconoCategoria categoria={p.categoria} size={19} />
      </span>
    </div>
  )
}

export function GaleriaProducto({ p }) {
  const urls = urlsImagenes(p)
  const [activa, setActiva] = useState(0)
  const actual = urls[activa] || urls[0] || null
  return (
    <div>
      <div className="relative w-full overflow-hidden rounded-xl border border-line bg-teal-tint">
        <div className="aspect-video w-full">
          <ImagenConRespaldo
            src={actual}
            alt={`${p.producto} — vista ${activa + 1}`}
            className="size-full object-cover"
          />
        </div>
        {!actual && (
          <div className="absolute inset-0 grid place-items-center text-teal-ink">
            <IconoCategoria categoria={p.categoria} size={64} />
          </div>
        )}
      </div>
      {urls.length > 1 && (
        <div className="mt-3 flex gap-2" role="group" aria-label="Vistas del producto">
          {urls.map((url, index) => (
            <button
              key={url}
              type="button"
              onClick={() => setActiva(index)}
              aria-pressed={index === activa}
              aria-label={`Vista ${index + 1}`}
              className={`w-20 overflow-hidden rounded-md border transition ${index === activa ? 'border-teal-ink ring-2 ring-teal-ink/25' : 'border-line opacity-70 hover:opacity-100'}`}
            >
              <div className="aspect-video w-full">
                <ImagenConRespaldo src={url} alt="" className="size-full object-cover" />
              </div>
            </button>
          ))
          }
        </div>
      )}
    </div>
  )
}

export function BotonAgregar({ sku, small }) {
  const q = useQuote()
  const dentro = q.tiene(sku)
  return (
    <button
      type="button"
      className={`btn ${dentro ? 'btn-line' : 'btn-dark'} ${small ? 'btn-sm' : ''}`}
      onClick={() => (dentro ? q.quitar(sku) : q.agregar(sku))}
      aria-pressed={dentro}
    >
      {dentro ? <Check size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
      {dentro ? 'En tu carrito' : 'Agregar al carrito'}
    </button>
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
