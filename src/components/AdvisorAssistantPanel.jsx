import { useState } from 'react'
import { Bot, Send, ShieldCheck, Sparkles, Trash2 } from 'lucide-react'
import { apiFetch } from '../lib/api.js'

const SUGERENCIAS_ASESOR = [
  '¿Qué productos tienen stock bajo o por debajo del mínimo en inventario?',
  'Dame un resumen de todas las campañas y cuál tiene mejor ROI',
  '¿Cuántas PQR están abiertas o en trámite y qué motivos tienen?',
  'Analiza los tiempos de respuesta del chatbot vs asesores y las ventas actuales',
]

export default function AdvisorAssistantPanel() {
  const [mensajes, setMensajes] = useState([])
  const [texto, setTexto] = useState('')
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')

  async function enviar(consulta = texto) {
    const limpio = consulta.trim()
    if (!limpio || cargando) return
    const next = [...mensajes, { role: 'user', content: limpio }]
    setMensajes(next)
    setTexto('')
    setCargando(true)
    setError('')
    try {
      const response = await apiFetch('/api/dashboard/asistente', {
        method: 'POST',
        body: JSON.stringify({ messages: next }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || `Error ${response.status}`)
      setMensajes((curr) => [...curr, { role: 'assistant', content: data.text }])
    } catch (e) {
      setError(e.message === 'sin_clave' ? 'Falta configurar GROQ_API_KEY.' : 'No se pudo consultar al copiloto interno.')
    } finally {
      setCargando(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white p-5">
        <div>
          <h2 className="flex items-center gap-2 text-2xl"><Sparkles size={22} className="text-teal-ink" /> Copiloto exclusivo de asesores</h2>
          <p className="mt-1 text-sm text-muted">
            Consulta en lenguaje natural todas las hojas de Google Sheets (stock, campañas, PQR, clientes, cotizaciones, ventas) y métricas en vivo de D1.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="chip chip-ok inline-flex items-center gap-1"><ShieldCheck size={14} aria-hidden="true" /> Solo asesores · Solo lectura</span>
          {mensajes.length > 0 && (
            <button type="button" className="btn btn-sm btn-line" onClick={() => setMensajes([])}>
              <Trash2 size={14} aria-hidden="true" /> Limpiar
            </button>
          )}
        </div>
      </div>

      <div className="flex h-[540px] flex-col overflow-hidden rounded-2xl border border-line bg-white">
        <div className="grow space-y-3 overflow-y-auto bg-[#eef2f6] p-5" role="log" aria-live="polite">
          {mensajes.length === 0 && (
            <div className="rounded-xl border border-line bg-white p-5">
              <p className="flex items-center gap-2 font-semibold text-navy"><Bot size={18} className="text-teal-ink" /> ¿Qué deseas consultar hoy?</p>
              <p className="mt-1 text-sm text-muted">El copiloto lee en tiempo real todas las pestañas del Sheet y la base operativa, con protección contra prompt injection.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {SUGERENCIAS_ASESOR.map((s) => (
                  <button key={s} type="button" className="chip chip-info cursor-pointer !px-3 !py-1.5 hover:bg-teal-ink hover:text-white" onClick={() => enviar(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {mensajes.map((m, idx) => (
            <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-relaxed ${m.role === 'user' ? 'bg-navy text-white' : 'border border-line bg-white text-ink shadow-xs'}`}>
                {m.content}
              </div>
            </div>
          ))}
          {cargando && (
            <div className="flex justify-start">
              <div className="rounded-2xl border border-line bg-white px-4 py-3 text-sm text-muted">Consultando hojas de Sheets y métricas…</div>
            </div>
          )}
        </div>

        {error && <p className="border-t border-line bg-bad-tint px-4 py-2 text-xs text-bad" role="alert">{error}</p>}

        <form className="flex items-center gap-2 border-t border-line bg-white p-3" onSubmit={(e) => { e.preventDefault(); enviar() }}>
          <input
            className="input"
            placeholder="Pregunta por stock, campañas, PQR, ventas, clientes o tiempos de respuesta…"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            maxLength={1000}
          />
          <button type="submit" className="btn btn-dark" disabled={!texto.trim() || cargando}>
            <Send size={17} aria-hidden="true" /> Consultar
          </button>
        </form>
      </div>
    </div>
  )
}
