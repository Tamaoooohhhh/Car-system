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
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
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
  const mejoresFechas = resumen?.mejoresFechas || []
  const sheets = resumen?.sheetsResumen || {}
  const maxLatencia = Math.max(...recientes.map((r) => r.ms), 1)

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-line bg-navy p-6 text-white">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-semibold">
              {pedidos > 0
                ? `${int(pedidos)} pedidos suman ${cop(ingresos)}`
                : 'Resumen operativo'}
            </h2>
            {pedidos > 0 && (
              <p className="mt-1 text-sm text-white/80">
                Balance neto de {cop(neto)} tras descontar {cop(gastosTotal)} en gastos.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onIrA('copiloto')}
            className="btn bg-white text-navy hover:bg-paper"
          >
            Consultar copiloto
          </button>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-lg bg-white/10 p-4">
            <p className="text-xs font-medium text-white/75">Ventas</p>
            <p className="mt-1 text-2xl font-semibold">{cop(ingresos)}</p>
            <p className="mt-1 text-xs text-white/80">{int(pedidos)} pedidos activos</p>
          </div>
          <div className="rounded-lg bg-white/10 p-4">
            <p className="text-xs font-medium text-white/75">Balance neto</p>
            <p className="mt-1 text-2xl font-semibold">{cop(neto)}</p>
            <p className="mt-1 text-xs text-white/80">Margen {margenPct}%</p>
          </div>
          <div className="rounded-lg bg-white/10 p-4">
            <p className="text-xs font-medium text-white/75">Cotizaciones</p>
            <p className="mt-1 text-2xl font-semibold">{int(embudo.cotizacionesTotales || 0)}</p>
            <p className="mt-1 text-xs text-white/80">{int(cotBot)} desde asistente</p>
          </div>
          <div className="rounded-lg bg-white/10 p-4">
            <p className="text-xs font-medium text-white/75">Calificación</p>
            <p className="mt-1 text-2xl font-semibold">
              {embudo.promedioCalificacion ? `${embudo.promedioCalificacion} / 5` : 'Sin datos'}
            </p>
            <p className="mt-1 text-xs text-white/80">
              {int(resumen?.conversationsWaiting ?? 0)} chats en espera
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-line bg-white p-6">
        <h3 className="text-xl font-semibold">Tiempos de respuesta</h3>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <article className="rounded-xl border border-line bg-teal-tint/40 p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-teal-ink">Asistente IA</span>
              {bot.muestras > 0 && <span className="chip chip-ok">{bot.instantaneasPct}% en 1.5 s o menos</span>}
            </div>
            <p className="mt-3 font-mono text-3xl font-semibold text-navy">{formatearDuracionMs(bot.promedioMs)}</p>
            <p className="text-xs text-muted">{int(bot.muestras || 0)} respuestas medidas</p>
            <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3 text-xs">
              <div><dt className="text-muted">Mínimo</dt><dd className="font-mono font-semibold text-ink">{formatearDuracionMs(bot.minMs)}</dd></div>
              <div><dt className="text-muted">Mediana</dt><dd className="font-mono font-semibold text-ink">{formatearDuracionMs(bot.medianaMs)}</dd></div>
              <div><dt className="text-muted">Máximo</dt><dd className="font-mono font-semibold text-ink">{formatearDuracionMs(bot.maxMs)}</dd></div>
            </dl>
          </article>

          <article className="rounded-xl border border-line bg-amber-50/60 p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-amber-900">Asesor humano</span>
              <span className="chip chip-neutral">{int(asesor.muestras || 0)} respuestas</span>
            </div>
            <p className="mt-3 font-mono text-3xl font-semibold text-navy">{formatearDuracionMs(asesor.promedioMs)}</p>
            <p className="text-xs text-muted">Desde el último mensaje del cliente</p>
            <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3 text-xs">
              <div><dt className="text-muted">Mínimo</dt><dd className="font-mono font-semibold text-ink">{formatearDuracionMs(asesor.minMs)}</dd></div>
              <div><dt className="text-muted">Mediana</dt><dd className="font-mono font-semibold text-ink">{formatearDuracionMs(asesor.medianaMs)}</dd></div>
              <div><dt className="text-muted">Máximo</dt><dd className="font-mono font-semibold text-ink">{formatearDuracionMs(asesor.maxMs)}</dd></div>
            </dl>
          </article>
        </div>

        {recientes.length > 0 && (
          <div className="mt-5 rounded-xl border border-line bg-paper p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
              <span className="font-semibold">Últimas {recientes.length} respuestas</span>
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-teal-ink" /> Asistente IA</span>
                <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-amber-500" /> Asesor</span>
              </div>
            </div>
            <div className="flex h-24 items-end gap-2">
              {recientes.map((item, idx) => {
                const h = Math.max(12, Math.round((Math.log10(item.ms + 10) / Math.log10(maxLatencia + 10)) * 100))
                return (
                  <div key={`${item.createdAt}-${idx}`} className="flex h-full flex-1 flex-col items-center justify-end">
                    <div
                      className={`w-full max-w-[28px] rounded-t-md ${item.tipo === 'chatbot' ? 'bg-teal-ink' : 'bg-amber-500'}`}
                      style={{ height: `${h}%` }}
                      title={`${item.tipo === 'chatbot' ? 'Asistente' : 'Asesor'}: ${formatearDuracionMs(item.ms)}`}
                    />
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-line bg-white p-6">
          <h3 className="text-xl font-semibold">Embudo de conversión</h3>
          <div className="mt-4 space-y-4">
            <BarraProporcional etiqueta="Conversaciones abiertas" valor={embudo.chatsTotales || 0} max={maxEmbudo} color="bg-[#07325a]" />
            <BarraProporcional etiqueta="Chats con asesor" valor={embudo.chatsConAsesor || 0} max={maxEmbudo} color="bg-[#0d4577]" />
            <BarraProporcional etiqueta="Cotizaciones enviadas" valor={embudo.cotizacionesTotales || 0} max={maxEmbudo} color="bg-teal-ink" />
            <BarraProporcional etiqueta="Pedidos realizados" valor={pedidos} max={maxEmbudo} color="bg-emerald-600" />
          </div>
          <div className="mt-5 grid grid-cols-3 gap-2 rounded-lg bg-paper p-3 text-center text-xs">
            <div><span className="block font-mono text-base font-semibold text-navy">{int(cotWeb)}</span><span className="text-muted">Web</span></div>
            <div><span className="block font-mono text-base font-semibold text-navy">{int(cotBot)}</span><span className="text-muted">Asistente</span></div>
            <div><span className="block font-mono text-base font-semibold text-navy">{int(cotPieza)}</span><span className="text-muted">Pieza específica</span></div>
          </div>
        </section>

        <section className="rounded-xl border border-line bg-white p-6">
          <h3 className="text-xl font-semibold">Gastos por categoría</h3>
          <div className="mt-4 space-y-3">
            {gastosCat.length ? gastosCat.map((g) => (
              <BarraProporcional key={g.category} etiqueta={g.category} valor={Number(g.total)} max={maxGasto} monto={cop(g.total)} color="bg-amber-500" />
            )) : <p className="text-sm text-muted">No hay gastos registrados.</p>}
          </div>

          <h4 className="mt-6 text-sm font-semibold text-navy">Referencias más vendidas</h4>
          <ul className="mt-2 divide-y divide-line text-sm">
            {topProductos.length ? topProductos.map((item) => (
              <li key={item.sku} className="flex items-center justify-between py-2">
                <span><strong className="mr-2 font-mono text-xs text-muted">{item.sku}</strong>{item.name}</span>
                <span className="font-mono text-xs font-semibold">{int(item.unidades)} u · {cop(item.total_cop)}</span>
              </li>
            )) : <li className="py-2 text-muted">Sin ventas registradas.</li>}
          </ul>

          <h4 className="mt-6 text-sm font-semibold text-navy">Mejores fechas de venta</h4>
          <ul className="mt-2 divide-y divide-line text-sm">
            {mejoresFechas.length ? mejoresFechas.map((dia) => (
              <li key={dia.fecha} className="flex items-center justify-between py-2">
                <span className="font-mono text-xs text-ink">{dia.fecha}</span>
                <span className="font-mono text-xs font-semibold">{int(dia.pedidos)} pedidos · {cop(dia.total_cop)}</span>
              </li>
            )) : <li className="py-2 text-muted">Sin fechas con ventas registradas.</li>}
          </ul>
        </section>
      </div>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-line bg-white p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-navy">Alertas de inventario</h3>
            <button type="button" className="text-xs font-semibold link" onClick={() => onIrA('productos')}>Ver catálogo</button>
          </div>
          {sheets.inventarioAlertas?.length ? (
            <ul className="mt-3 space-y-2 text-sm">
              {sheets.inventarioAlertas.map((alerta) => (
                <li key={alerta.sku} className="flex items-center justify-between rounded-lg bg-amber-50 px-3 py-2 text-amber-950">
                  <span><strong className="font-mono text-xs">{alerta.sku}</strong> · {alerta.producto}</span>
                  <span className="font-mono text-xs font-semibold">{alerta.stockFisico} / mín {alerta.stockMinimo}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted">
              {sheets.inventarioTotal ? `${int(sheets.inventarioTotal)} referencias sin alertas.` : 'Sin datos de inventario disponibles.'}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-line bg-white p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-navy">Campañas</h3>
            <button type="button" className="text-xs font-semibold link" onClick={() => onIrA('campanas')}>Abrir campañas</button>
          </div>
          <p className="mt-3 text-sm text-muted">
            {sheets.campanasTotal
              ? `${int(sheets.campanasTotal)} campañas registradas (${int(sheets.campanasActivas)} activas).`
              : 'No hay campañas registradas.'}
          </p>
        </div>
      </section>
    </div>
  )
}
