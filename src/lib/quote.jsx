import { createContext, useContext, useEffect, useMemo, useState } from 'react'

const KEY = 'carsystem.cotizacion.v1'
const Ctx = createContext(null)

const vacio = { items: [], origen: 'web_quote', datos: { nombre: '', tipo: '', marca: '', linea: '', anio: '', placa: '', telefono: '', correo: '', notas: '', consentimiento: false } }

export function QuoteProvider({ children }) {
  const [state, setState] = useState(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || 'null')
      return raw && raw.items ? { ...vacio, ...raw, datos: { ...vacio.datos, ...raw.datos } } : vacio
    } catch {
      return vacio
    }
  })
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(state))
  }, [state])

  const api = useMemo(
    () => ({
      items: state.items,
      origen: state.origen,
      datos: state.datos,
      total: state.items.reduce((a, i) => a + i.qty, 0),
      tiene: (sku) => state.items.some((i) => i.sku === sku),
      agregar: (sku) =>
        setState((s) => (s.items.some((i) => i.sku === sku) ? s : { ...s, items: [...s.items, { sku, qty: 1 }] })),
      quitar: (sku) => setState((s) => ({ ...s, items: s.items.filter((i) => i.sku !== sku) })),
      cantidad: (sku, qty) =>
        setState((s) => ({ ...s, items: s.items.map((i) => (i.sku === sku ? { ...i, qty: Math.max(1, Math.min(999, qty || 1)) } : i)) })),
      datosSet: (patch) => setState((s) => ({ ...s, datos: { ...s.datos, ...patch } })),
      marcarOrigenAsistente: () => setState((s) => ({ ...s, origen: 'assistant' })),
      marcarOrigenPiezaEspecifica: () => setState((s) => ({ ...s, origen: 'specific_part' })),
      limpiar: () => setState(vacio),
    }),
    [state],
  )
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

export const useQuote = () => useContext(Ctx)
