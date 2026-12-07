import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { ChevronDown, LayoutDashboard, LogIn, LogOut, Menu, ReceiptText, Settings, ShoppingCart, X } from 'lucide-react'
import { empresa } from '../config/empresa'
import { apiFetch, clearAuthToken } from '../lib/api.js'
import { useQuote } from '../lib/quote.jsx'
import AssistantWidget from './AssistantWidget.jsx'

const NAV = [
  { to: '/catalogo', label: 'Catálogo' },
  { to: '/talleres', label: 'Para talleres y particulares' },
  { to: '/como-cotizamos', label: 'Cómo cotizamos' },
  { to: '/pieza-especifica', label: 'Pieza específica' },
]

const navClass = ({ isActive }) =>
  `px-3 py-2 text-[0.95rem] font-medium rounded-md transition-colors ${isActive ? 'text-navy bg-teal-tint' : 'text-muted hover:text-navy hover:bg-paper'}`

export default function SiteLayout() {
  const [open, setOpen] = useState(false)
  const [user, setUser] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [authError, setAuthError] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { total } = useQuote()

  useEffect(() => {
    let active = true
    apiFetch('/api/auth/session')
      .then(async (response) => {
        if (!response.ok) throw new Error(`El servidor respondió ${response.status}`)
        const session = await response.json()
        if (active) setUser(session.autenticado ? session : null)
      })
      .catch((error) => {
        if (active) setAuthError(error.message || 'No se pudo verificar la sesión.')
      })
      .finally(() => {
        if (active) setAuthLoading(false)
      })
    return () => { active = false }
  }, [])

  async function salir() {
    setLoggingOut(true)
    setAuthError('')
    try {
      const response = await apiFetch('/api/auth/logout', { method: 'POST' })
      if (!response.ok) throw new Error(`El servidor respondió ${response.status}`)
      const accountId = user?.role === 'customer' ? String(user.id || user.email || '') : ''
      if (accountId) {
        localStorage.removeItem(`carsystem.chat.account.${accountId}.v1`)
      }
      localStorage.removeItem('carsystem.chat.public.v3')
      localStorage.removeItem('carsystem.chat.public.v2')
      clearAuthToken()
      setUser(null)
      navigate('/', { replace: true })
    } catch (error) {
      setAuthError(error.message || 'No se pudo cerrar la sesión.')
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <>
      <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-orange focus:text-navy focus:px-4 focus:py-2 focus:rounded-md">
        Saltar al contenido
      </a>
      <header className="sticky top-0 z-40 bg-white border-b border-line">
        <div className="wrap flex items-center justify-between gap-4 h-[72px]">
          <Link to="/" aria-label="CarSystem, ir al inicio" className="shrink-0 flex items-center">
            <img src="/logo.png" alt="CarSystem" width="78" height="50" className="h-[52px] w-auto" />
          </Link>
          <nav aria-label="Principal" className="hidden lg:flex items-center gap-1">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} className={navClass}>{n.label}</NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            {authLoading ? (
              <span className="size-9" aria-label="Verificando sesión" />
            ) : user ? (
              <details className="group relative">
                <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-full p-1 pr-2 transition-colors hover:bg-paper [&::-webkit-details-marker]:hidden">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#078dab] via-[#0d4577] to-[#07325a] text-sm font-bold uppercase text-white ring-2 ring-teal-tint">
                    {user.nombre?.trim().charAt(0).toLocaleUpperCase('es-CO') || '?'}
                  </span>
                  <span className="hidden max-w-36 truncate text-sm font-semibold text-navy sm:block">{user.nombre}</span>
                  <ChevronDown size={15} className="hidden text-muted sm:block" aria-hidden="true" />
                  <span className="sr-only">Abrir menú de perfil</span>
                </summary>
                <div className="absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-xl border border-line bg-white shadow-lg">
                  <div className="border-b border-line px-4 py-3">
                    <p className="truncate font-semibold">{user.nombre}</p>
                    {user.email && <p className="truncate text-sm text-muted">{user.email}</p>}
                    <p className="mt-1 text-xs text-muted">{user.tipo === 'workshop' ? 'Cuenta de taller' : user.tipo === 'individual' ? 'Cuenta particular' : 'Cuenta de asesor'}</p>
                  </div>
                  <Link to="/perfil" onClick={(event) => event.currentTarget.closest('details').removeAttribute('open')} className="flex items-center gap-2 px-4 py-3 text-sm font-medium hover:bg-paper">
                    <Settings size={16} aria-hidden="true" /> Perfil y ajustes
                  </Link>
                  {user.role === 'customer' && (
                    <Link to="/compras" onClick={(event) => event.currentTarget.closest('details').removeAttribute('open')} className="flex items-center gap-2 border-t border-line px-4 py-3 text-sm font-medium hover:bg-paper">
                      <ReceiptText size={16} aria-hidden="true" /> Historial de compras
                    </Link>
                  )}
                  {user.role === 'admin' && (
                    <Link to="/dashboard-asesores" onClick={(event) => event.currentTarget.closest('details').removeAttribute('open')} className="flex items-center gap-2 border-t border-line px-4 py-3 text-sm font-medium hover:bg-paper">
                      <LayoutDashboard size={16} aria-hidden="true" /> Dashboard de asesores
                    </Link>
                  )}
                  <button type="button" className="flex w-full items-center gap-2 border-t border-line px-4 py-3 text-left text-sm font-medium text-bad hover:bg-bad-tint disabled:opacity-50" onClick={salir} disabled={loggingOut}>
                    <LogOut size={16} aria-hidden="true" /> {loggingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}
                  </button>
                </div>
              </details>
            ) : (
              <Link to="/ingresar" className="btn btn-line btn-sm" aria-label="Ingresar o crear una cuenta">
                <LogIn size={17} aria-hidden="true" />
                <span className="hidden sm:inline">Ingresar</span>
              </Link>
            )}
            <Link to="/cotizacion" className="btn btn-primary btn-sm">
              <ShoppingCart size={17} aria-hidden="true" />
              <span>Mi carrito</span>
              <span className="mono ml-0.5 bg-navy text-white rounded px-1.5 text-xs leading-5" aria-label={`${total} unidades en el carrito`}>{total}</span>
            </Link>
            <button
              type="button"
              className="lg:hidden btn btn-line btn-sm"
              aria-expanded={open}
              aria-controls="menu-movil"
              onClick={() => setOpen((v) => !v)}
            >
              {open ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
              <span className="sr-only">{open ? 'Cerrar menú' : 'Abrir menú'}</span>
            </button>
          </div>
        </div>
        {open && (
          <nav id="menu-movil" aria-label="Principal móvil" className="lg:hidden border-t border-line bg-white">
            <div className="wrap py-3 grid gap-1">
              {NAV.map((n) => (
                <NavLink key={n.to} to={n.to} className={navClass} onClick={() => setOpen(false)}>{n.label}</NavLink>
              ))}
            </div>
          </nav>
        )}
      </header>

      {authError && (
        <p className="wrap py-2 text-sm text-bad" role="status">
          No se pudo verificar la cuenta: {authError}
        </p>
      )}
      <main id="contenido" tabIndex={-1} className="outline-none">
        <Outlet context={{ user, setUser, authLoading, authError }} />
      </main>

      <footer className="border-t border-line bg-paper mt-24">
        <div className="wrap py-14 grid gap-10 md:grid-cols-[1.2fr_1fr_1fr_1fr]">
          <div>
            <img src="/logo.png" alt="CarSystem" width="78" height="50" className="h-[56px] w-auto" />
            <p className="mt-4 text-sm text-muted max-w-[34ch]">{empresa.razonSocial} · Distribuidor de repuestos desde {empresa.fundacion}.</p>
          </div>
          <div>
            <h2 className="text-sm font-bold tracking-normal mb-3">Visítanos</h2>
            <p className="text-sm text-muted">{empresa.sede}</p>
            <p className="text-sm text-muted mt-3">Entregas en {empresa.cobertura.join(', ')}.</p>
          </div>
          <div>
            <h2 className="text-sm font-bold tracking-normal mb-3">Horario</h2>
            <ul className="text-sm text-muted space-y-1">
              {empresa.horario.map((h) => (
                <li key={h.dias}><span className="text-ink font-medium">{h.dias}:</span> {h.horas}</li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="text-sm font-bold tracking-normal mb-3">Más información</h2>
            <ul className="text-sm space-y-1.5">
              <li><Link className="link" to="/garantia">Garantía</Link></li>
              <li><Link className="link" to="/privacidad">Privacidad y datos personales</Link></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-line">
          <p className="wrap py-4 text-xs text-muted">
            Precio, disponibilidad y plazo de entrega se confirman en cada cotización.
          </p>
        </div>
      </footer>
      <AssistantWidget
        user={user}
        authLoading={authLoading}
        abrirEnPiezaEspecifica={pathname === '/pieza-especifica'}
        origenSolicitud={pathname === '/pieza-especifica' ? 'specific_part' : 'assistant'}
      />
    </>
  )
}
