import { useEffect, useState } from 'react'
import { Link, useNavigate, useOutletContext } from 'react-router-dom'
import { ArrowLeft, Check, ShieldCheck } from 'lucide-react'
import { apiFetch } from '../lib/api.js'
import {
  isValidColombianPhone,
  isValidEmail,
  isValidPassword,
  normalizeColombianPhone,
  normalizeEmail,
} from '../lib/auth-security.js'

const API_ERRORS = {
  datos_invalidos: 'Revisa el nombre, el teléfono y los datos del taller.',
  sesion_no_valida: 'Tu sesión venció. Ingresa de nuevo para continuar.',
  cuenta_no_encontrada: 'No encontramos los datos de esta cuenta.',
  credenciales_invalidas: 'La contraseña actual no es correcta.',
  clave_insegura: 'La contraseña debe tener al menos 8 caracteres, una mayúscula, un número y un símbolo.',
  correo_ya_registrado: 'Ese correo ya está asociado a otra cuenta.',
  perfil_no_actualizado: 'No se pudieron guardar los cambios. Inténtalo de nuevo.',
  clave_no_actualizada: 'No se pudo actualizar la contraseña. Inténtalo de nuevo.',
}

export default function Perfil() {
  const { user, setUser, authLoading, authError } = useOutletContext()
  const navigate = useNavigate()
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [savingPassword, setSavingPassword] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [passwordSuccess, setPasswordSuccess] = useState('')
  const [originalEmail, setOriginalEmail] = useState('')

  useEffect(() => {
    if (authLoading) return
    if (!user) {
      if (authError) {
        setError(authError)
        setLoading(false)
      } else {
        navigate('/ingresar?error=perfil', { replace: true })
      }
      return
    }

    let active = true
    apiFetch('/api/auth/profile')
      .then(async (response) => {
        const data = await response.json().catch(() => ({}))
        if (!response.ok) {
          if (response.status === 401) {
            navigate('/ingresar?error=perfil', { replace: true })
            return
          }
          throw new Error(API_ERRORS[data.error] || 'No se pudo cargar el perfil.')
        }
        if (active) {
          setProfile(data)
          setOriginalEmail(data.email || '')
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'No se pudo cargar el perfil.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [authError, authLoading, navigate, user?.autenticado, user?.role])

  async function guardar(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setSuccess('')
    const form = event.currentTarget
    const body = Object.fromEntries(new FormData(form))
    if (!isValidEmail(body.email)) {
      setError('Escribe un correo electrónico válido.')
      setSaving(false)
      return
    }
    if (!isValidColombianPhone(body.telefono)) {
      setError('Escribe un celular colombiano válido de 10 dígitos que empiece por 3.')
      setSaving(false)
      return
    }
    body.email = normalizeEmail(body.email)
    body.telefono = normalizeColombianPhone(body.telefono)
    try {
      const response = await apiFetch('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify(body),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(API_ERRORS[data.error] || 'No se pudieron guardar los cambios.')
      setProfile(data)
      setUser(data)
      setOriginalEmail(data.email || '')
      const emailPassword = form.querySelector('input[name="claveActualEmail"]')
      if (emailPassword) emailPassword.value = ''
      setSuccess('Tus datos se actualizaron correctamente.')
    } catch (requestError) {
      setError(requestError.message || 'No se pudieron guardar los cambios.')
    } finally {
      setSaving(false)
    }
  }

  async function cambiarClave(event) {
    event.preventDefault()
    setSavingPassword(true)
    setPasswordError('')
    setPasswordSuccess('')
    const form = event.currentTarget
    const body = Object.fromEntries(new FormData(form))
    if (!isValidEmail(body.email)) {
      setError('Escribe un correo electrónico válido.')
      setSaving(false)
      return
    }
    if (!isValidColombianPhone(body.telefono)) {
      setError('Escribe un celular colombiano válido de 10 dígitos que empiece por 3.')
      setSaving(false)
      return
    }
    body.email = normalizeEmail(body.email)
    body.telefono = normalizeColombianPhone(body.telefono)
    if (!isValidPassword(body.claveNueva)) {
      setPasswordError('La contraseña debe tener al menos 8 caracteres, una mayúscula, un número y un símbolo.')
      setSavingPassword(false)
      return
    }
    if (body.claveNueva !== body.confirmarClave) {
      setPasswordError('La nueva contraseña y su confirmación no coinciden.')
      setSavingPassword(false)
      return
    }
    try {
      const response = await apiFetch('/api/auth/password', {
        method: 'POST',
        body: JSON.stringify({ claveActual: body.claveActual, claveNueva: body.claveNueva }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(API_ERRORS[data.error] || 'No se pudo actualizar la contraseña.')
      form.reset()
      setPasswordSuccess('Tu contraseña se actualizó correctamente.')
    } catch (requestError) {
      setPasswordError(requestError.message || 'No se pudo actualizar la contraseña.')
    } finally {
      setSavingPassword(false)
    }
  }

  if (loading) {
    return <section className="wrap py-16" aria-live="polite">Cargando tu perfil…</section>
  }

  if (!profile) {
    return (
      <section className="wrap py-12">
        <p className="rounded-lg border border-bad/30 bg-bad-tint p-4 text-sm text-bad" role="alert">
          {error || 'No se pudo cargar el perfil.'}
        </p>
        <Link to="/" className="link mt-5 inline-flex items-center gap-2"><ArrowLeft size={16} aria-hidden="true" /> Volver al inicio</Link>
      </section>
    )
  }

  const editable = profile.role !== 'admin'
  const tipoCuenta = profile.tipo === 'workshop' ? 'Taller' : profile.tipo === 'individual' ? 'Particular' : 'Asesor'
  const errorEmailVivo = (profile.email || '').trim() && !isValidEmail(profile.email)
    ? 'Escribe un correo electrónico válido.'
    : ''
  const errorTelefonoVivo = (profile.telefono || '').trim() && !isValidColombianPhone(profile.telefono)
    ? 'Escribe un celular colombiano válido de 10 dígitos que empiece por 3.'
    : ''

  return (
    <section className="wrap py-10 md:py-16">
      <Link to="/" className="link inline-flex items-center gap-2"><ArrowLeft size={16} aria-hidden="true" /> Volver al sitio</Link>
      <div className="mx-auto mt-8 max-w-2xl">
        <header className="flex items-center gap-4 border-b border-line pb-6">
          <span className="grid size-16 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#078dab] via-[#0d4577] to-[#07325a] text-2xl font-bold uppercase text-white ring-4 ring-teal-tint">
            {profile.nombre?.trim().charAt(0).toLocaleUpperCase('es-CO') || '?'}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-teal-ink">Tu cuenta · {tipoCuenta}</p>
            <h1 className="mt-1 truncate text-3xl">{profile.nombre}</h1>
          </div>
        </header>

        <div className="mt-6 rounded-xl border border-line bg-white p-5 shadow-sm sm:p-8">
          {editable ? (
            <form className="grid gap-5" onSubmit={guardar}>
              <div>
                <label htmlFor="profile-name" className="label">Nombre completo</label>
                <input id="profile-name" name="nombre" className="input" autoComplete="name" required minLength={2} maxLength={80} value={profile.nombre || ''} onChange={(event) => setProfile({ ...profile, nombre: event.target.value })} />
              </div>
              <div>
                <label htmlFor="profile-email" className="label">Correo electrónico</label>
                <input id="profile-email" name="email" className="input" type="email" autoComplete="email" required maxLength={254} value={profile.email || ''} onChange={(event) => setProfile({ ...profile, email: event.target.value })} aria-invalid={errorEmailVivo ? 'true' : undefined} />
                {errorEmailVivo
                  ? <p className="mt-1 text-xs text-bad" role="alert">{errorEmailVivo}</p>
                  : <p className="mt-1 text-xs text-muted">El correo también es tu usuario para iniciar sesión.</p>}
              </div>
              {profile.email !== originalEmail && (
                <div>
                  <label htmlFor="profile-email-password" className="label">Confirma tu contraseña para cambiar el correo</label>
                  <input id="profile-email-password" name="claveActualEmail" className="input" type="password" autoComplete="current-password" required />
                </div>
              )}
              <div>
                <label htmlFor="profile-phone" className="label">Teléfono</label>
                <input id="profile-phone" name="telefono" className="input" type="tel" inputMode="numeric" autoComplete="tel" required maxLength={20} value={profile.telefono || ''} onChange={(event) => setProfile({ ...profile, telefono: event.target.value })} aria-invalid={errorTelefonoVivo ? 'true' : undefined} />
                {errorTelefonoVivo && <p className="mt-1 text-xs text-bad" role="alert">{errorTelefonoVivo}</p>}
              </div>
              {profile.tipo === 'workshop' && (
                <>
                  <div>
                    <label htmlFor="profile-workshop" className="label">Nombre del taller</label>
                    <input id="profile-workshop" name="taller" className="input" required maxLength={120} value={profile.taller || ''} onChange={(event) => setProfile({ ...profile, taller: event.target.value })} />
                  </div>
                  <div>
                    <label htmlFor="profile-city" className="label">Municipio</label>
                    <input id="profile-city" name="ciudad" className="input" required maxLength={80} value={profile.ciudad || ''} onChange={(event) => setProfile({ ...profile, ciudad: event.target.value })} />
                  </div>
                </>
              )}
              {error && <p className="text-sm text-bad" role="alert">{error}</p>}
              {success && <p className="flex items-center gap-2 text-sm text-ok" role="status"><Check size={16} aria-hidden="true" />{success}</p>}
              <button type="submit" className="btn btn-dark mt-1 w-full sm:w-fit" disabled={saving}>
                {saving ? 'Guardando…' : 'Guardar cambios'}
              </button>
            </form>
          ) : (
            <div className="flex items-start gap-3 rounded-lg border border-line p-4 text-sm text-muted">
              <ShieldCheck size={20} className="shrink-0 text-teal-ink" aria-hidden="true" />
              <p>La información de esta cuenta administrativa se gestiona de forma segura desde el servidor.</p>
            </div>
          )}

          {editable && (
            <section className="mt-10 border-t border-line pt-8" aria-labelledby="password-heading">
              <h2 id="password-heading" className="text-2xl">Seguridad</h2>
              <p className="mt-2 text-sm text-muted">Cambia tu contraseña cuando lo necesites. Usa al menos 8 caracteres, una mayúscula, un número y un símbolo.</p>
              <form className="mt-5 grid gap-5" onSubmit={cambiarClave}>
                <div>
                  <label htmlFor="current-password" className="label">Contraseña actual</label>
                  <input id="current-password" name="claveActual" className="input" type="password" autoComplete="current-password" required />
                </div>
                <div>
                  <label htmlFor="new-password" className="label">Nueva contraseña</label>
                  <input id="new-password" name="claveNueva" className="input" type="password" autoComplete="new-password" required minLength={8} maxLength={200} />
                </div>
                <div>
                  <label htmlFor="confirm-password" className="label">Confirmar nueva contraseña</label>
                  <input id="confirm-password" name="confirmarClave" className="input" type="password" autoComplete="new-password" required minLength={8} maxLength={200} />
                </div>
                {passwordError && <p className="text-sm text-bad" role="alert">{passwordError}</p>}
                {passwordSuccess && <p className="flex items-center gap-2 text-sm text-ok" role="status"><Check size={16} aria-hidden="true" />{passwordSuccess}</p>}
                <button type="submit" className="btn btn-line w-full sm:w-fit" disabled={savingPassword}>
                  {savingPassword ? 'Actualizando…' : 'Actualizar contraseña'}
                </button>
              </form>
            </section>
          )}
        </div>
      </div>
    </section>
  )
}
