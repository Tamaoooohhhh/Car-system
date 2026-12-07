import { useEffect, useState } from 'react'
import { Link, useNavigate, useOutletContext } from 'react-router-dom'
import { ArrowLeft, PackageSearch } from 'lucide-react'
import { apiFetch } from '../lib/api.js'
import { cop, fecha } from '../lib/format.js'

const ESTADOS = {
  paid: 'Pagado',
  confirmed: 'Confirmado',
  preparing: 'En preparación',
  dispatched: 'Despachado',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
}

export default function HistorialCompras() {
  const { user, authLoading, authError } = useOutletContext()
  const navigate = useNavigate()
  const [pedidos, setPedidos] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (authLoading) return
    if (!user) {
      if (authError) {
        setError(authError)
        setLoading(false)
      } else {
        navigate('/ingresar?error=historial', { replace: true })
      }
      return
    }
    if (user.role !== 'customer') {
      navigate(user.role === 'admin' ? '/dashboard-asesores' : '/', { replace: true })
      return
    }

    let active = true
    apiFetch('/api/orders')
      .then(async (response) => {
        const data = await response.json().catch(() => ({}))
        if (!response.ok) {
          if (response.status === 401) {
            navigate('/ingresar?error=historial', { replace: true })
            return
          }
          if (response.status === 404 && data.error === 'no_encontrado') {
            throw new Error('El historial de compras aún no está disponible en este servidor.')
          }
          throw new Error('No pudimos cargar tu historial de compras. Inténtalo de nuevo más tarde.')
        }
        if (active) setPedidos(data.pedidos)
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'No se pudo cargar tu historial de compras.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [authError, authLoading, navigate, user?.role])

  if (loading) {
    return <section className="wrap py-16" aria-live="polite">Cargando tu historial de compras…</section>
  }

  return (
    <section className="wrap py-10 md:py-16">
      <Link to="/" className="link inline-flex items-center gap-2"><ArrowLeft size={16} aria-hidden="true" /> Volver al sitio</Link>
      <div className="mx-auto mt-8 max-w-3xl">
        <header className="border-b border-line pb-6">
          <p className="text-sm font-semibold text-teal-ink">Tu cuenta</p>
          <h1 className="mt-1 text-3xl">Historial de compras</h1>
          <p className="mt-2 text-sm text-muted">Consulta el estado y los productos de tus pedidos.</p>
        </header>

        {error ? (
          <p className="mt-6 text-sm text-muted" role="status">{error}</p>
        ) : pedidos.length === 0 ? (
          <div className="mt-10 text-center">
            <PackageSearch size={28} className="mx-auto text-muted" aria-hidden="true" />
            <h2 className="mt-3 text-lg font-semibold">Aún no has realizado compras</h2>
            <p className="mt-1 text-sm text-muted">Tus pedidos aparecerán aquí.</p>
            <Link to="/catalogo" className="link mt-3 inline-block">Explorar catálogo</Link>
          </div>
        ) : (
          <ul className="mt-6 grid gap-4">
            {pedidos.map((pedido) => (
              <li key={pedido.id} className="rounded-xl border border-line bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
                  <div>
                    <p className="text-sm text-muted">Pedido del {fecha(pedido.created_at)}</p>
                    <p className="mono mt-1 break-all text-xs text-muted">{pedido.id}</p>
                  </div>
                  <span className="rounded-full bg-teal-tint px-3 py-1 text-sm font-semibold text-teal-ink">
                    {ESTADOS[pedido.status] || pedido.status}
                  </span>
                </div>
                <ul className="grid gap-2 py-4 text-sm">
                  {pedido.items.map((item) => (
                    <li key={item.sku} className="flex justify-between gap-4">
                      <span>{item.name} <span className="text-muted">× {item.quantity}</span></span>
                      <span className="shrink-0">{cop(item.unit_price_cop * item.quantity)}</span>
                    </li>
                  ))}
                </ul>
                <div className="flex justify-between border-t border-line pt-4 font-semibold">
                  <span>Total</span>
                  <span>{cop(pedido.total_cop)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
