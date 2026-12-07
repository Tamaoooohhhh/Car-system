import { Activity, Bot, Clock, Megaphone, PackageCheck, Sparkles, TrendingUp, UserCheck } from 'lucide-react'
import { cop, int } from '../lib/format.js'

export function formatearDuracionMs(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '—'
  if (ms < 1000) return `${Math.round(ms)} ms`
  if (ms < 60000) return `${(ms / 1000).toFixed(2)} s`
  const mins = Math.floor(ms / 60000)
  const secs = Math.round((ms % 60000) / 1000)
  return `${mins}m ${secs}s`
}

function BarraProporcional({ etiqueta, valor, max, monto, color = 'bg-teal-ink' }) {
  const pct = max > 0 ? Math.max(4, Math.min(100, Math.round((valor / max) * 100))) : 0
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium text-ink">{etiqueta}</span>
        <span className="font-mono text-xs text-muted">{monto ?? int(valor)}</span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-paper">
        <div className={`h-full rounded-full ${color} transition-all duration-500`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

export default function DashboardAnalytics({ resumen, onIrA }) {
  const ingresos = Number(resumen?.orders?.revenue || 0)
  const pedidos = Number(resumen?.orders?.count || 0)
  const gastosTotal = Number(resumen?.expenses?.total || 0)
  const neto = ingresos - gastosTotal
  const margenPct = ingresos > 0 ? Math.round((neto / ingresos) * 100) : 0

  const embudo = resumen?.embudo || {}
  const tiempos = resumen?.tiemposRespuesta || {}
  const bot = tiempos.chatbot || {}
  const asesor = tiempos.asesor || {}
  const recientes = tiempos.recientes || []

  const origenes = new Map((embudo.cotizacionesPorOrigen || []).map((r) => [r.source, Number(r.count || 0)]))
  const cotWeb = origenes.get('web_quote') || 0
  const cotBot = origenes.get('assistant') || 0
  const cotPieza = origenes.get('specific_part') || 0

  const maxEmbudo = Math.max(embudo.chatsTotales || 0, embudo.cotizacionesTotales || 0, pedidos, 1)
  const gastosCat = resumen?.gastosPorCategoria || []
  const maxGasto = Math.max(...gastosCat.map((g) => Number(g.total || 0)), 1)
  const topProductos = resumen?.topProductos || []
  const sheets = resumen?.sheetsResumen || {}
  const maxLatencia = Math.max(...recientes.map((r) => r.ms), 1)

  return (
    <div className="space-y-8">
      {/* Acto 1: Narrativa ejecutiva */}
      <section className="overflow-hidden rounded-2xl border border-line bg-gradient-to-br from-[#07325a] via-[#0b4776] to-[#078dab] p-6 text-white shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold tracking-wide">
              <Activity size={13} aria-hidden="true" /> Historia operativa en vivo
            </p>
            <h2 className="mt-3 text-2xl font-bold md:text-3xl">
              {pedidos > 0
                ? `${int(pedidos)} pedidos acumulan ${cop(ingresos)} con un balance operativo de ${cop(neto)}`
                : 'Listo para acompañar cada consulta desde el primer mensaje hasta la entrega'}
            </h2>
            <p className="mt-2 text-sm text-white/80">
              Recorre el flujo completo: cómo responde la tienda, cómo convierten las cotizaciones y dónde están las oportunidades de inventario y campañas.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onIrA('copiloto')}
            className="btn bg-white text-navy hover:bg-paper"
          >
            <Sparkles size={16} aria-hidden="true" /> Preguntar al Copiloto IA
          </button>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl bg-white/10 p-4 backdrop-blur-sm">
            <p className="text-xs font-medium text-white/75">Ingresos por ventas</p>
            <p className="mt-1 text-2xl font-bold">{cop(ingresos)}</p>
            <p className="mt-1 text-xs text-white/80">{int(pedidos)} pedidos activos</p>
          </div>
          <div className="rounded-xl bg-white/10 p-4 backdrop-blur-sm">
            <p className="text-xs font-medium text-white/75">Balance neto (Ventas − Gastos)</p>
            <p className="mt-1 text-2xl font-bold">{cop(neto)}</p>
            <p className="mt-1 text-xs text-white/80">Margen {margenPct}% · Gastos {cop(gastosTotal)}</p>
          </div>
          <div className="rounded-xl bg-white/10 p-4 backdrop-blur-sm">
            <p className="text-xs font-medium text-white/75">Cotizaciones recibidas</p>
            <p className="mt-1 text-2xl font-bold">{int(embudo.cotizacionesTotales || 0)}</p>
            <p className="mt-1 text-xs text-white/80">{int(cotBot)} preparadas por asistente</p>
          </div>
          <div className="rounded-xl bg-white/10 p-4 backdrop-blur-sm">
            <p className="text-xs font-medium text-white/75">Satisfacción & Bandeja</p>
            <p className="mt-1 text-2xl font-bold">
              {embudo.promedioCalificacion ? `${embudo.promedioCalificacion} / 5` : 'Sin calif.'}
            </p>
            <p className="mt-1 text-xs text-white/80">
              {int(resumen?.conversationsWaiting ?? 0)} chats esperando asesor
            </p>
          </div>
        </div>
      </section>

      {/* Acto 2: Velocidad de respuesta exacta (Chatbot vs Asesor) */}
      <section className="rounded-2xl border border-line bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-teal-ink">Acto 1 · Velocidad de atención</p>
            <h3 className="mt-1 text-xl font-bold">Tiempos de respuesta exactos: Chatbot vs. Asesor humano</h3>
          </div>
          <span className="chip chip-info inline-flex items-center gap-1">
            <Clock size={14} aria-hidden="true" /> Precisión en milisegundos y segundos
          </span>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <article className="rounded-xl border border-teal-200 bg-teal-tint/40 p-5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 font-semibold text-teal-ink">
                <Bot size={18} aria-hidden="true" /> Asistente IA (Chatbot)
              </span>
              <span className="chip chip-ok">{bot.muestras ? `${bot.instantaneasPct}% ≤ 1.5 s` : 'Sin datos'}</span>
            </div>
            <p className="mt-3 font-mono text-3xl font-bold text-navy">{formatearDuracionMs(bot.promedioMs)}</p>
            <p className="text-xs text-muted">Promedio de respuesta ({int(bot.muestras || 0)} respuestas medidas)</p>
            <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-teal-200/70 pt-3 text-xs">
              <div><dt className="text-muted">Mínimo</dt><dd className="font-mono font-semibold text-ink">{formatearDuracionMs(bot.minMs)}</dd></div>
              <div><dt className="text-muted">Mediana</dt><dd className="font-mono font-semibold text-ink">{formatearDuracionMs(bot.medianaMs)}</dd></div>
              <div><dt className="text-muted">Máximo</dt><dd className="font-mono font-semibold text-ink">{formatearDuracionMs(bot.maxMs)}</dd></div>
            </dl>
          </article>

          <article className="rounded-xl border border-amber-200 bg-amber-50/60 p-5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 font-semibold text-amber-900">
                <UserCheck size={18} aria-hidden="true" /> Asesor humano
              </span>
              <span className="chip chip-neutral">{int(asesor.muestras || 0)} intervenciones</span>
            </div>
            <p className="mt-3 font-mono text-3xl font-bold text-navy">{formatearDuracionMs(asesor.promedioMs)}</p>
            <p className="text-xs text-muted">Promedio desde último mensaje del cliente hasta respuesta humana</p>
            <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-amber-200/80 pt-3 text-xs">
              <div><dt className="text-muted">Mínimo</dt><dd className="font-mono font-semibold text-ink">{formatearDuracionMs(asesor.minMs)}</dd></div>
              <div><dt className="text-muted">Mediana</dt><dd className="font-mono font-semibold text-ink">{formatearDuracionMs(asesor.medianaMs)}</dd></div>
              <div><dt className="text-muted">Máximo</dt><dd className="font-mono font-semibold text-ink">{formatearDuracionMs(asesor.maxMs)}</dd></div>
            </dl>
          </article>
        </div>

        {recientes.length > 0 && (
          <div className="mt-5 rounded-xl border border-line bg-paper p-4">
            <p className="mb-3 text-xs font-semibold text-muted">Últimas {recientes.length} respuestas registradas (escala logarítmica visual)</p>
            <div className="flex h-24 items-end gap-2">
              {recientes.map((item, idx) => {
                const h = Math.max(12, Math.round((Math.log10(item.ms + 10) / Math.log10(maxLatencia + 10)) * 100))
                return (
                  <div key={`${item.createdAt}-${idx}`} className="group relative flex flex-1 flex-col items-center justify-end h-full">
                    <div
                      className={`w-full max-w-[28px] rounded-t-md transition-all ${item.tipo === 'chatbot' ? 'bg-teal-ink' : 'bg-amber-500'}`}
                      style={{ height: `${h}%` }}
                      title={`${item.tipo === 'chatbot' ? 'Chatbot' : 'Asesor'}: ${formatearDuracionMs(item.ms)}`}
                    />
                  </div>
                )
              })}
            </div>
            <div className="mt-2 flex items-center gap-4 text-xs text-muted">
              <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-teal-ink" /> Chatbot</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-amber-500" /> Asesor humano</span>
            </div>
          </div>
        )}
      </section>

      {/* Acto 3: Embudo de conversión y fuentes */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-line bg-white p-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-ink">Acto 2 · Recorrido de conversión</p>
          <h3 className="mt-1 text-xl font-bold">Del primer contacto al pedido</h3>
          <div className="mt-5 space-y-4">
            <BarraProporcional etiqueta="1. Conversaciones abiertas" valor={embudo.chatsTotales || 0} max={maxEmbudo} color="bg-[#07325a]" />
            <BarraProporcional etiqueta="2. Chats escalados a asesor" valor={embudo.chatsConAsesor || 0} max={maxEmbudo} color="bg-[#0d4577]" />
            <BarraProporcional etiqueta="3. Cotizaciones enviadas" valor={embudo.cotizacionesTotales || 0} max={maxEmbudo} color="bg-teal-ink" />
            <BarraProporcional etiqueta="4. Pedidos realizados" valor={pedidos} max={maxEmbudo} color="bg-emerald-600" />
          </div>
          <div className="mt-5 grid grid-cols-3 gap-2 rounded-xl bg-paper p-3 text-center text-xs">
            <div><span className="block font-mono text-base font-bold text-navy">{int(cotWeb)}</span><span className="text-muted">Web directa</span></div>
            <div><span className="block font-mono text-base font-bold text-navy">{int(cotBot)}</span><span className="text-muted">Vía Asistente</span></div>
            <div><span className="block font-mono text-base font-bold text-navy">{int(cotPieza)}</span><span className="text-muted">Pieza específica</span></div>
          </div>
        </section>

        <section className="rounded-2xl border border-line bg-white p-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-ink">Acto 3 · Estructura de gastos y top demanda</p>
          <h3 className="mt-1 text-xl font-bold">Distribución de gastos</h3>
          <div className="mt-4 space-y-3">
            {gastosCat.length ? gastosCat.map((g) => (
              <BarraProporcional key={g.category} etiqueta={g.category} valor={Number(g.total)} max={maxGasto} monto={cop(g.total)} color="bg-amber-500" />
            )) : <p className="text-sm text-muted">Aún no hay gastos registrados.</p>}
          </div>

          <h4 className="mt-6 flex items-center gap-2 text-sm font-bold text-navy">
            <TrendingUp size={16} aria-hidden="true" /> Referencias más vendidas
          </h4>
          <ul className="mt-2 divide-y divide-line text-sm">
            {topProductos.length ? topProductos.map((item) => (
              <li key={item.sku} className="flex items-center justify-between py-2">
                <span><strong className="font-mono text-xs text-muted mr-2">{item.sku}</strong>{item.name}</span>
                <span className="font-mono text-xs font-semibold">{int(item.unidades)} u · {cop(item.total_cop)}</span>
              </li>
            )) : <li className="py-2 text-muted">Sin ventas registradas todavía.</li>}
          </ul>
        </section>
      </div>

      {/* Acto 4: Pulso de Sheets (Inventario y Campañas) */}
      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-line bg-white p-5">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-bold text-navy"><PackageCheck size={18} /> Alertas de inventario (Sheets)</h3>
            <button type="button" className="text-xs font-semibold link" onClick={() => onIrA('productos')}>Ver catálogo</button>
          </div>
          {sheets.inventarioAlertas?.length ? (
            <ul className="mt-3 space-y-2 text-sm">
              {sheets.inventarioAlertas.map((alerta) => (
                <li key={alerta.sku} className="flex items-center justify-between rounded-lg bg-amber-50 px-3 py-2 text-amber-950">
                  <span><strong className="font-mono text-xs">{alerta.sku}</strong> · {alerta.producto}</span>
                  <span className="font-mono text-xs font-semibold">Stock: {alerta.stockFisico} / mín {alerta.stockMinimo}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted">
              {sheets.inventarioTotal ? `${int(sheets.inventarioTotal)} referencias monitoreadas sin alertas críticas.` : 'Conecta la pestaña inventario en Sheets para ver alertas automáticas de stock.'}
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-line bg-white p-5">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-bold text-navy"><Megaphone size={18} /> Campañas en Google Sheets</h3>
            <button type="button" className="text-xs font-semibold link" onClick={() => onIrA('campanas')}>Gestionar campañas</button>
          </div>
          <p className="mt-3 text-sm text-muted">
            {sheets.campanasTotal
              ? `${int(sheets.campanasTotal)} campañas registradas en la hoja campanas (${int(sheets.campanasActivas)} activas).`
              : 'Administra pautas, alcance, mensajes y ROI directamente desde la pestaña Campañas.'}
          </p>
          <button type="button" className="btn btn-sm btn-line mt-4" onClick={() => onIrA('campanas')}>
            Abrir control de campañas
          </button>
        </div>
      </section>
    </div>
  )
}
