import { useState } from 'react'
import { Pencil, Plus, RefreshCw, X } from 'lucide-react'
import { cop, int } from '../lib/format.js'

const CAMPANA_VACIA = {
  campanaId: '',
  nombre: '',
  canal: 'Instagram',
  tipo: 'Pauta',
  fechaInicio: new Date().toISOString().slice(0, 10),
  fechaFin: new Date().toISOString().slice(0, 10),
  objetivo: '',
  inversionCop: '',
  publicaciones: '1',
  alcance: '0',
  interacciones: '0',
  clics: '0',
  mensajes: '0',
  contactos: '0',
  cotizaciones: '0',
  ventas: '0',
  valorVentasCop: '0',
  notaMedicion: '',
  estado: 'Activa',
}

export default function DashboardCampaigns({ campanas, cargando, onRecargar, onGuardar }) {
  const [form, setForm] = useState(CAMPANA_VACIA)
  const [editId, setEditId] = useState('')
  const [mostrarFormulario, setMostrarFormulario] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')

  const totalInversion = campanas.reduce((s, c) => s + Number(c.inversionCop || 0), 0)
  const totalVentas = campanas.reduce((s, c) => s + Number(c.valorVentasCop || 0), 0)
  const totalAlcance = campanas.reduce((s, c) => s + Number(c.alcance || 0), 0)
  const totalMensajes = campanas.reduce((s, c) => s + Number(c.mensajes || 0), 0)
  const roiGlobal = totalInversion > 0 ? Math.round(((totalVentas - totalInversion) / totalInversion) * 100) : 0

  async function submit(event) {
    event.preventDefault()
    setGuardando(true)
    setError('')
    try {
      await onGuardar(form, editId)
      setForm({ ...CAMPANA_VACIA })
      setEditId('')
      setMostrarFormulario(false)
    } catch (e) {
      setError(e.message || 'No se pudo guardar la campaña.')
    } finally {
      setGuardando(false)
    }
  }

  function editar(c) {
    setEditId(c.campanaId)
    setMostrarFormulario(true)
    setForm({
      ...CAMPANA_VACIA,
      ...c,
      inversionCop: String(c.inversionCop ?? 0),
      publicaciones: String(c.publicaciones ?? 0),
      alcance: String(c.alcance ?? 0),
      interacciones: String(c.interacciones ?? 0),
      clics: String(c.clics ?? 0),
      mensajes: String(c.mensajes ?? 0),
      contactos: String(c.contactos ?? 0),
      cotizaciones: String(c.cotizaciones ?? 0),
      ventas: String(c.ventas ?? 0),
      valorVentasCop: String(c.valorVentasCop ?? 0),
    })
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h2 className="text-2xl">Campañas</h2>
        </div>
        <button type="button" className="btn btn-sm btn-line" onClick={onRecargar} disabled={cargando}>
          <RefreshCw size={15} aria-hidden="true" /> Actualizar
        </button>
        <button type="button" className="btn btn-sm btn-primary" onClick={() => { setForm({ ...CAMPANA_VACIA }); setEditId(''); setMostrarFormulario(true) }}>
          <Plus size={15} aria-hidden="true" /> Nueva campaña
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-line bg-white p-4"><p className="text-xs text-muted">Inversión</p><p className="mt-1 text-2xl font-semibold">{cop(totalInversion)}</p></div>
        <div className="rounded-xl border border-line bg-white p-4"><p className="text-xs text-muted">Ventas atribuidas</p><p className="mt-1 text-2xl font-semibold text-teal-ink">{cop(totalVentas)}</p></div>
        <div className="rounded-xl border border-line bg-white p-4"><p className="text-xs text-muted">ROI estimado</p><p className={`mt-1 text-2xl font-semibold ${roiGlobal >= 0 ? 'text-emerald-700' : 'text-bad'}`}>{roiGlobal}%</p></div>
        <div className="rounded-xl border border-line bg-white p-4"><p className="text-xs text-muted">Alcance</p><p className="mt-1 text-2xl font-semibold">{int(totalAlcance)}</p><p className="text-xs text-muted">{int(totalMensajes)} mensajes</p></div>
      </div>

      {error && <p className="rounded-lg bg-bad-tint px-4 py-3 text-sm text-bad" role="alert">{error}</p>}

      {mostrarFormulario && (
        <form className="grid gap-3 rounded-xl border border-line bg-white p-5 sm:grid-cols-2 lg:grid-cols-4" onSubmit={submit}>
          <div className="flex items-center justify-between gap-2 sm:col-span-2 lg:col-span-4">
            <h3 className="text-lg font-semibold">{editId ? `Editar campaña ${editId}` : 'Registrar campaña'}</h3>
            <button
              type="button"
              className="rounded-md p-1.5 text-muted hover:bg-paper hover:text-navy"
              onClick={() => { setMostrarFormulario(false); setForm({ ...CAMPANA_VACIA }); setEditId('') }}
              aria-label="Cerrar formulario de campaña"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        <label className="text-sm">ID (ej. CMP-03)<input className="input mt-1" required maxLength={32} disabled={Boolean(editId)} value={form.campanaId} onChange={(e) => setForm({ ...form, campanaId: e.target.value.toUpperCase() })} /></label>
        <label className="text-sm sm:col-span-2">Nombre de campaña<input className="input mt-1" required maxLength={160} value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} /></label>
        <label className="text-sm">Estado
          <select className="input mt-1" value={form.estado} onChange={(e) => setForm({ ...form, estado: e.target.value })}>
            {['Activa', 'Pausada', 'Programada', 'Finalizada'].map((est) => <option key={est} value={est}>{est}</option>)}
          </select>
        </label>
        <label className="text-sm">Canal<input className="input mt-1" required maxLength={80} value={form.canal} onChange={(e) => setForm({ ...form, canal: e.target.value })} /></label>
        <label className="text-sm">Tipo<input className="input mt-1" required maxLength={60} value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })} /></label>
        <label className="text-sm">Fecha inicio<input className="input mt-1" type="date" required value={form.fechaInicio} onChange={(e) => setForm({ ...form, fechaInicio: e.target.value })} /></label>
        <label className="text-sm">Fecha fin<input className="input mt-1" type="date" required value={form.fechaFin} onChange={(e) => setForm({ ...form, fechaFin: e.target.value })} /></label>
        <label className="text-sm">Inversión (COP)<input className="input mt-1" type="number" min="0" required value={form.inversionCop} onChange={(e) => setForm({ ...form, inversionCop: e.target.value })} /></label>
        <label className="text-sm">Alcance<input className="input mt-1" type="number" min="0" value={form.alcance} onChange={(e) => setForm({ ...form, alcance: e.target.value })} /></label>
        <label className="text-sm">Clics<input className="input mt-1" type="number" min="0" value={form.clics} onChange={(e) => setForm({ ...form, clics: e.target.value })} /></label>
        <label className="text-sm">Mensajes<input className="input mt-1" type="number" min="0" value={form.mensajes} onChange={(e) => setForm({ ...form, mensajes: e.target.value })} /></label>
        <label className="text-sm">Cotizaciones<input className="input mt-1" type="number" min="0" value={form.cotizaciones} onChange={(e) => setForm({ ...form, cotizaciones: e.target.value })} /></label>
        <label className="text-sm">Ventas (unidades)<input className="input mt-1" type="number" min="0" value={form.ventas} onChange={(e) => setForm({ ...form, ventas: e.target.value })} /></label>
        <label className="text-sm">Valor ventas (COP)<input className="input mt-1" type="number" min="0" value={form.valorVentasCop} onChange={(e) => setForm({ ...form, valorVentasCop: e.target.value })} /></label>
        <label className="text-sm">Objetivo<input className="input mt-1" maxLength={300} value={form.objetivo} onChange={(e) => setForm({ ...form, objetivo: e.target.value })} /></label>
        <div className="flex gap-2 sm:col-span-2 lg:col-span-4">
          <button type="submit" className="btn btn-dark" disabled={guardando}>
            {guardando ? 'Guardando…' : editId ? 'Guardar cambios' : 'Agregar campaña'}
          </button>
          <button type="button" className="btn btn-line" onClick={() => { setMostrarFormulario(false); setForm({ ...CAMPANA_VACIA }); setEditId('') }}>Cancelar</button>
        </div>
      </form>
      )}

      <div className="overflow-x-auto rounded-xl border border-line bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-paper">
            <tr>{['ID', 'Campaña', 'Estado', 'Inversión', 'Alcance / Clics', 'Mensajes / Cotiz.', 'Ventas', 'ROI', 'Acción'].map((h) => <th key={h} className="p-3">{h}</th>)}</tr>
          </thead>
          <tbody>
            {campanas.map((c) => {
              const inv = Number(c.inversionCop || 0)
              const val = Number(c.valorVentasCop || 0)
              const roi = inv > 0 ? Math.round(((val - inv) / inv) * 100) : 0
              return (
                <tr key={c.campanaId} className="border-t border-line align-top">
                  <td className="p-3 font-mono text-xs">{c.campanaId}</td>
                  <td className="p-3">
                    <span className="font-semibold">{c.nombre}</span>
                    <span className="block text-xs text-muted">{c.canal} · {c.fechaInicio}–{c.fechaFin}</span>
                  </td>
                  <td className="p-3"><span className={`chip ${c.estado === 'Activa' ? 'chip-ok' : c.estado === 'Pausada' ? 'chip-bad' : 'chip-neutral'}`}>{c.estado}</span></td>
                  <td className="p-3 whitespace-nowrap">{cop(inv)}</td>
                  <td className="p-3">{int(c.alcance)} <span className="block text-xs text-muted">{int(c.clics)} clics</span></td>
                  <td className="p-3">{int(c.mensajes)} msgs <span className="block text-xs text-muted">{int(c.cotizaciones)} cotiz.</span></td>
                  <td className="p-3 whitespace-nowrap">{cop(val)} <span className="block text-xs text-muted">{int(c.ventas)} cierres</span></td>
                  <td className={`p-3 font-mono font-semibold ${roi >= 0 ? 'text-emerald-700' : 'text-bad'}`}>{roi}%</td>
                  <td className="p-3"><button type="button" className="btn btn-sm btn-line" onClick={() => editar(c)}><Pencil size={14} aria-hidden="true" /> Editar</button></td>
                </tr>
              )
            })}
            {!cargando && !campanas.length && <tr><td className="p-5 text-muted" colSpan="9">No hay campañas registradas.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
