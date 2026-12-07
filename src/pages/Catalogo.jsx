import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Search, X } from 'lucide-react'
import { buscarProductos, useCatalog } from '../lib/catalog-store.jsx'
import { BloquePieza, Cabecera, TarjetaProducto } from '../components/ui.jsx'

export default function Catalogo() {
  const [params, setParams] = useSearchParams()
  const categoria = params.get('categoria') || ''
  const [q, setQ] = useState('')
  const { productos, categorias, loading, error, recargar } = useCatalog()
  const items = useMemo(
    () => buscarProductos(productos, q).filter((product) => !categoria || product.categoria === categoria),
    [productos, q, categoria],
  )

  const setCategoria = (c) => {
    const next = new URLSearchParams(params)
    if (c) next.set('categoria', c)
    else next.delete('categoria')
    setParams(next, { replace: true })
  }
  const hayFiltros = q || categoria
  const limpiar = () => { setQ(''); setCategoria('') }

  return (
    <>
      <Cabecera titulo="Catálogo de referencia">
        Información actualizada desde Google Sheets. La compatibilidad y las especificaciones se muestran tal como están registradas.
      </Cabecera>

      <section className="wrap py-10" aria-label="Buscar en el catálogo">
        <div className="max-w-3xl">
          <div>
            <label htmlFor="q" className="label">Buscar por nombre, SKU, marca, referencia o compatibilidad</label>
            <div className="relative">
              <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" />
              <input id="q" type="search" className="input pl-10" placeholder="Ej.: pastillas, FR-101, Mazda 3" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar por categoría">
          <button type="button" className={`chip ${!categoria ? 'chip-info' : 'chip-neutral'} !py-1.5 !px-3 cursor-pointer`} aria-pressed={!categoria} onClick={() => setCategoria('')}>Todas</button>
          {categorias.map((c) => (
            <button key={c} type="button" className={`chip ${categoria === c ? 'chip-info' : 'chip-neutral'} !py-1.5 !px-3 cursor-pointer`} aria-pressed={categoria === c} onClick={() => setCategoria(c)}>{c}</button>
          ))}
          {hayFiltros && (
            <button type="button" className="ml-auto text-sm link inline-flex items-center gap-1" onClick={limpiar}><X size={14} aria-hidden="true" /> Limpiar filtros</button>
          )}
        </div>

        {loading && <p className="mt-6 text-sm text-muted" role="status">Consultando Google Sheets…</p>}
        {error && <div className="mt-6 rounded-lg border border-line bg-white p-5" role="alert">
          <p>{error} La tienda no muestra datos locales desactualizados.</p>
          <button type="button" className="btn btn-line btn-sm mt-3" onClick={recargar}>Intentar de nuevo</button>
        </div>}
        {!loading && !error && <p className="mt-6 text-sm text-muted" role="status" aria-live="polite">
          {items.length} de {productos.length} referencias
        </p>}

        {!loading && !error && items.length > 0 && (
          <div className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((product) => <TarjetaProducto key={product.sku} p={product} />)}
          </div>
        )}

        {!loading && !error && items.length === 0 && (
          <div className="mt-6">
            <BloquePieza compacto texto="No encontramos esa referencia en el catálogo, pero eso no significa que no podamos conseguirla. Cuéntanos qué buscas y un asesor lo consulta." />
          </div>
        )}
      </section>

      {!loading && !error && items.length > 0 && (
        <section className="wrap mt-6"><BloquePieza compacto /></section>
      )}
    </>
  )
}
