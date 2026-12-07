import { MessageCircle, ShieldCheck } from 'lucide-react'
import { Cabecera } from '../components/ui.jsx'

export default function PiezaEspecifica() {
  return (
    <>
      <Cabecera titulo="¿Buscas una pieza específica?">
        Cuéntale al asistente qué repuesto necesitas. Si no está en el catálogo, te ayudará a preparar una solicitud para que un asesor la consulte.
      </Cabecera>
      <div className="wrap grid gap-12 py-10 lg:grid-cols-[0.8fr_1.2fr]">
        <section className="grid gap-6 self-start">
          <h2 className="text-2xl">Te ayudamos a encontrarla</h2>
          <ul className="grid gap-4 text-muted">
            <li><strong className="text-ink">Describe la pieza</strong> o comparte su referencia, si la conoces.</li>
            <li><strong className="text-ink">Cuéntanos sobre el vehículo</strong>: marca, línea y año, o su placa.</li>
            <li><strong className="text-ink">Indica cómo contactarte</strong> para que el equipo pueda responder.</li>
          </ul>
          <div className="rounded-lg border border-line bg-white p-5">
            <div className="flex items-start gap-3">
              <ShieldCheck size={20} className="mt-0.5 shrink-0 text-teal-ink" aria-hidden="true" />
              <div>
                <h3 className="font-semibold">Tu solicitud, paso a paso</h3>
                <p className="mt-1 text-sm text-muted">
                  El asistente pedirá tu autorización antes de reunir tus datos. Después podrás revisar y enviar la solicitud para que un asesor confirme compatibilidad, precio y disponibilidad.
                </p>
              </div>
            </div>
          </div>
        </section>
        <section className="self-start rounded-xl border border-line bg-paper p-6" aria-labelledby="pieza-chat-heading">
          <div className="flex items-start gap-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-teal-tint text-teal-ink">
              <MessageCircle size={22} aria-hidden="true" />
            </span>
            <div>
              <h2 id="pieza-chat-heading" className="text-xl font-semibold">Conversa con el asistente</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                Abre el chat con el botón «¿Te ayudamos?» en la esquina inferior derecha. Escribe qué pieza buscas y el asistente te guiará paso a paso para preparar tu solicitud.
              </p>
            </div>
          </div>
        </section>
      </div>
    </>
  )
}
