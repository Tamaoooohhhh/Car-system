import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, LockKeyhole } from 'lucide-react'
import { apiFetch, setAuthToken } from '../lib/api.js'
import {
  isValidColombianPhone,
  isValidEmail,
  isValidPassword,
  normalizeColombianPhone,
  normalizeEmail,
} from '../lib/auth-security.js'

function mensajeBloqueo(segundos) {
  if (segundos >= 3600) return '1 hora'
  if (segundos >= 60) {
    const minutos = Math.ceil(segundos / 60)
    return `${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}`
  }
  return `${segundos} ${segundos === 1 ? 'segundo' : 'segundos'}`
}

export default function AssessorLogin() {
  const navigate = useNavigate()
  const [registrar, setRegistrar] = useState(false)
  const [tipo, setTipo] = useState('individual')
  const [telefono, setTelefono] = useState('')
  const [correo, setCorreo] = useState('')
  const [mensajeError, setMensajeError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const errorTelefonoVivo = registrar && telefono.trim() && !isValidColombianPhone(telefono)
    ? 'Escribe un celular colombiano válido de 10 dígitos que empiece por 3.'
    : ''
  const errorCorreoVivo = registrar && correo.trim() && !isValidEmail(correo)
    ? 'Escribe un correo electrónico válido.'
    : ''
  const params = new URLSearchParams(window.location.search)
  const errorUrl = {
    configuracion: 'El acceso administrativo no está configurado todavía.',
    datos: 'Revisa los datos ingresados.',
    clave: 'La contraseña debe tener al menos 8 caracteres, una mayúscula, un número y un símbolo.',
    duplicado: 'Ya existe una cuenta con ese correo.',
    credenciales: 'Correo o clave incorrectos.',
    sesion: 'Inicia sesión con una cuenta de asesor para acceder al dashboard.',
    perfil: 'Inicia sesión para consultar y actualizar tu perfil.',
    bloqueado: 'Demasiados intentos fallidos. Inténtalo de nuevo más tarde.',
    historial: 'Inicia sesión con tu cuenta de cliente para consultar tus compras.',
  }[params.get('error')] || ''
  const error = mensajeError || errorUrl

  function cambiarModo(value) {
    setRegistrar(value)
    setMensajeError('')
    window.history.replaceState({}, '', window.location.pathname)
  }

  async function enviar(event) {
    event.preventDefault()
    setMensajeError('')
    const form = event.currentTarget
    const body = Object.fromEntries(new FormData(form))
    if (registrar) {
      if (!isValidColombianPhone(body.telefono)) {
        setMensajeError('Escribe un celular colombiano válido de 10 dígitos que empiece por 3.')
        return
      }
      if (!isValidEmail(body.email)) {
        setMensajeError('Escribe un correo electrónico válido.')
        return
      }
      if (!isValidPassword(body.clave)) {
        setMensajeError('La contraseña debe tener al menos 8 caracteres, una mayúscula, un número y un símbolo.')
        return
      }
      body.telefono = normalizeColombianPhone(body.telefono)
      body.email = normalizeEmail(body.email)
    }
    setEnviando(true)
    try {
      const response = await apiFetch(registrar ? '/api/auth/register' : '/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(body),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        if (data.error === 'cuenta_bloqueada') {
          throw new Error(`Demasiados intentos fallidos. Inténtalo de nuevo en ${mensajeBloqueo(data.retryAfterSeconds)}.`)
        }
        const messages = {
          acceso_no_configurado: 'El acceso administrativo aún no está configurado.',
          datos_invalidos: 'Revisa la información ingresada.',
          cuenta_no_creada: 'No se pudo crear la cuenta. Verifica si el correo ya está registrado.',
          credenciales_invalidas: 'Correo o contraseña incorrectos.',
          clave_insegura: 'La contraseña debe tener al menos 8 caracteres, una mayúscula, un número y un símbolo.',
          origen_invalido: 'No se pudo validar el origen de la solicitud.',
          almacenamiento_no_configurado: 'El servicio de cuentas no está disponible todavía.',
        }
        throw new Error(messages[data.error] || 'No se pudo completar la solicitud. Inténtalo de nuevo.')
      }
      if (typeof data.sessionToken !== 'string' || !data.sessionToken) {
        throw new Error('El servidor no inició la sesión. Inténtalo de nuevo.')
      }
      setAuthToken(data.sessionToken)
      navigate(data.role === 'admin' ? '/dashboard-asesores' : '/', { replace: true })
    } catch (requestError) {
      setMensajeError(requestError.message || 'No se pudo conectar con el servicio. Inténtalo de nuevo.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <main className="min-h-screen bg-paper px-4 py-12">
      <div className="mx-auto max-w-md">
        <Link to="/" className="link inline-flex items-center gap-2"><ArrowLeft size={16} aria-hidden="true" /> Volver al sitio</Link>
        <section className="mt-8 rounded-xl border border-line bg-white p-6 shadow-sm sm:p-8">
          <img src="/logo.png" alt="CarSystem" className="mb-6 h-12 w-auto" />
          <div className="mb-6 flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-full bg-teal-tint text-navy"><LockKeyhole size={20} aria-hidden="true" /></span>
            <div>
              <h1 className="text-2xl">{registrar ? 'Crear cuenta' : 'Ingresar'}</h1>
              <p className="mt-1 text-sm text-muted">Accede a tu cuenta para continuar.</p>
            </div>
          </div>
          <div className="mb-5 grid grid-cols-2 rounded-lg bg-paper p-1 text-sm">
            <button type="button" className={`rounded-md px-3 py-2 ${!registrar ? 'bg-white font-semibold shadow-sm' : 'text-muted'}`} onClick={() => cambiarModo(false)}>Ingresar</button>
            <button type="button" className={`rounded-md px-3 py-2 ${registrar ? 'bg-white font-semibold shadow-sm' : 'text-muted'}`} onClick={() => cambiarModo(true)}>Crear cuenta</button>
          </div>
          <form className="grid gap-4" onSubmit={enviar}>
            {registrar ? (
              <>
                <div>
                  <label htmlFor="account-type" className="mb-1 block text-sm font-semibold">Tipo de cuenta</label>
                  <select id="account-type" name="tipo" className="input" value={tipo} onChange={(event) => setTipo(event.target.value)}>
                    <option value="individual">Particular</option>
                    <option value="workshop">Taller</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="account-name" className="mb-1 block text-sm font-semibold">{tipo === 'workshop' ? 'Nombre de quien administra la cuenta' : 'Nombre completo'}</label>
                  <input id="account-name" name="nombre" className="input" autoComplete="name" required maxLength={80} />
                </div>
                {tipo === 'workshop' && (
                  <>
                    <div>
                      <label htmlFor="workshop-name" className="mb-1 block text-sm font-semibold">Nombre del taller</label>
                      <input id="workshop-name" name="taller" className="input" required maxLength={120} />
                    </div>
                    <div>
                      <label htmlFor="workshop-city" className="mb-1 block text-sm font-semibold">Municipio</label>
                      <input id="workshop-city" name="ciudad" className="input" required maxLength={80} />
                    </div>
                  </>
                )}
                <div>
                  <label htmlFor="account-phone" className="mb-1 block text-sm font-semibold">Teléfono</label>
                  <input id="account-phone" name="telefono" className="input" type="tel" inputMode="numeric" autoComplete="tel" placeholder="3001234567" required maxLength={20} value={telefono} onChange={(event) => setTelefono(event.target.value)} aria-invalid={errorTelefonoVivo ? 'true' : undefined} />
                  {errorTelefonoVivo
                    ? <p className="mt-1 text-xs text-bad" role="alert">{errorTelefonoVivo}</p>
                    : <p className="mt-1 text-xs text-muted">Celular de Colombia (10 dígitos, empieza por 3).</p>}
                </div>
              </>
            ) : (
              <div>
                <label htmlFor="account-user" className="mb-1 block text-sm font-semibold">Correo o usuario</label>
                <input id="account-user" name="usuario" className="input" autoComplete="username" required maxLength={254} />
              </div>
            )}
            {registrar && (
              <div>
                <label htmlFor="account-email" className="mb-1 block text-sm font-semibold">Correo electrónico</label>
                <input id="account-email" name="email" className="input" type="email" autoComplete="email" required maxLength={254} value={correo} onChange={(event) => setCorreo(event.target.value)} aria-invalid={errorCorreoVivo ? 'true' : undefined} />
                {errorCorreoVivo && <p className="mt-1 text-xs text-bad" role="alert">{errorCorreoVivo}</p>}
              </div>
            )}
            <div>
              <label htmlFor="account-password" className="mb-1 block text-sm font-semibold">Contraseña</label>
              <input id="account-password" name="clave" type="password" className="input" autoComplete={registrar ? 'new-password' : 'current-password'} required minLength={registrar ? 8 : 1} maxLength={200} />
              {registrar && <p className="mt-1 text-xs text-muted">Usa al menos 8 caracteres, una mayúscula, un número y un símbolo.</p>}
            </div>
            {registrar && (
              <label className="flex items-start gap-2 text-sm text-muted">
                <input type="checkbox" name="consentimiento" value="true" required className="mt-1 accent-[#07325a]" />
                <span>Autorizo el tratamiento de mis datos personales para crear y administrar mi cuenta. Consulta la <Link to="/privacidad" className="link">política de privacidad</Link>.</span>
              </label>
            )}
            {error && <p className="text-sm text-bad" role="alert">{error}</p>}
            <button type="submit" className="btn btn-dark mt-2 w-full" disabled={enviando}>
              {enviando ? 'Procesando…' : registrar ? 'Crear cuenta' : 'Ingresar'}
            </button>
          </form>
        </section>
      </div>
    </main>
  )
}
