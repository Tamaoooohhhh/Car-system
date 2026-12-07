import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { apiFetch } from './api.js'

const CatalogContext = createContext(null)

export function CatalogProvider({ children }) {
  const [productos, setProductos] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const cargar = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await apiFetch('/api/catalogo', { cache: 'no-store' })
      const data = await response.json().catch(() => ({}))
      if (!response.ok || !Array.isArray(data.productos)) {
        throw new Error(data.error === 'google_sheets_no_configurado'
          ? 'El catálogo de Google Sheets no está configurado.'
          : 'No se pudo consultar el catálogo de Google Sheets.')
      }
      setProductos(data.productos)
    } catch (cause) {
      setProductos([])
      setError(cause.message || 'No se pudo consultar el catálogo de Google Sheets.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { cargar() }, [cargar])

  const value = useMemo(() => ({
    productos,
    categorias: [...new Set(productos.map((producto) => producto.categoria).filter(Boolean))].sort(),
    loading,
    error,
    recargar: cargar,
    porSku: (sku) => productos.find((producto) => producto.sku === sku),
  }), [productos, loading, error, cargar])

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
}

export function useCatalog() {
  const catalog = useContext(CatalogContext)
  if (!catalog) throw new Error('useCatalog debe usarse dentro de CatalogProvider.')
  return catalog
}

export function buscarProductos(productos, query) {
  const normalizedQuery = String(query || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
  if (!normalizedQuery) return productos
  return productos.filter((product) => [
    product.sku,
    product.producto,
    product.categoria,
    product.marca,
    product.referencia,
    product.compatibilidad,
    product.especificacion,
  ].join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(normalizedQuery))
}
