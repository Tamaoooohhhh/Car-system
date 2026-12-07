import { useState } from 'react'
import { Link } from 'react-router-dom'
import { empresa } from '../config/empresa'

export function Field({ id, label, error, hint, children }) {
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      {children}
      {hint && !error && <p className="text-xs text-muted mt-1">{hint}</p>}
      {error && <p id={`${id}-err`} className="err" role="alert">{error}</p>}
    </div>
  )
}

export const inputProps = (id, error) => ({
  id,
  className: 'input',
  'aria-invalid': error ? 'true' : undefined,
  'aria-describedby': error ? `${id}-err` : undefined,
})

export function Consentimiento({ checked, onChange, error }) {
  return (
    <div>
      <label className="flex gap-3 items-start cursor-pointer">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-1 size-5 accent-[#07325a]"
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? 'consent-err' : undefined}
        />
        <span className="text-sm">
          Autorizo a {empresa.razonSocial} a tratar mis datos personales para atender esta solicitud, según la Ley 1581 de 2012.{' '}
          <Link to="/privacidad" className="link" target="_blank">Ver aviso de privacidad</Link>.
        </span>
      </label>
      {error && <p id="consent-err" className="err" role="alert">{error}</p>}
    </div>
  )
}

export function Envio({ onEnviar, onValidar, onEnviado, ocultarConfirmacion = false, etiqueta = 'Enviar solicitud' }) {
  const [enviando, setEnviando] = useState(false)
  const [errorEnvio, setErrorEnvio] = useState('')
  const [aviso, setAviso] = useState('')
  const [id, setId] = useState('')

  const enviar = async () => {
    setErrorEnvio('')
    setAviso('')
    if (!onValidar()) return
    setEnviando(true)
    try {
      const resultado = await onEnviar()
      setId(resultado.id)
      if (resultado.sheetsSync === false) {
        setAviso('La solicitud quedó guardada, pero no se sincronizó con el catálogo interno. No la reenvíes; contacta a un asesor para verificarla.')
      }
      if (typeof onEnviado === 'function') onEnviado(resultado)
    } catch (error) {
      console.error('[solicitud] No se pudo enviar el formulario.', error)
      setErrorEnvio(error.message || 'No se pudo guardar la solicitud. Inténtalo de nuevo.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn btn-primary" onClick={enviar} disabled={enviando || Boolean(id)}>
          {enviando ? 'Guardando…' : id ? 'Solicitud enviada' : etiqueta}
        </button>
      </div>
      {errorEnvio && <p className="err" role="alert">{errorEnvio}</p>}
      {id && !ocultarConfirmacion && <p className="text-sm text-ok" role="status">Tu solicitud quedó guardada. Referencia: <span className="mono">{id.slice(0, 8).toUpperCase()}</span>.</p>}
      {aviso && <p className="text-sm text-muted" role="alert">{aviso}</p>}
    </div>
  )
}
