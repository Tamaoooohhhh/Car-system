import { Link } from 'react-router-dom'
import { Cabecera } from '../components/ui.jsx'

const CONDICIONES = [
  { t: 'Un asesor para tu taller', d: 'Conoce tu historial y tus referencias habituales. Tu trato sigue siendo con una persona, no con un formulario.' },
  { t: 'Crédito para talleres con historial', d: 'Las condiciones de crédito las define la gerencia según el historial de compra del taller.' },
  { t: 'Descuentos por volumen', d: 'Los autoriza la coordinación comercial. Se confirman en cada cotización, no se publican.' },
  { t: 'Cotización con plazo confirmado', d: 'La cotización indica disponibilidad y plazo. Las rutas de entrega salen a las 10:00 a. m. y a las 3:00 p. m.; el plazo de cada pedido se confirma al cotizar.' },
]

export default function Talleres() {
  return (
    <>
      <Cabecera titulo="Atención para talleres y particulares">
        Vendemos repuestos tanto a talleres como a propietarios de vehículos. Si buscas una pieza para tu vehículo, <Link to="/pieza-especifica" className="link">pídela desde la página</Link>, incluso si no aparece en el catálogo.
      </Cabecera>
      <div className="wrap py-10">
        <div className="w-full text-left">
          <h2 className="text-left text-2xl">Condiciones</h2>
          <ul className="mt-4 border-t border-navy">
            {CONDICIONES.map((c) => (
              <li key={c.t} className="py-5 text-left border-b border-line">
                <h3 className="text-left text-lg">{c.t}</h3>
                <p className="mt-1 max-w-[60ch] text-left text-muted">{c.d}</p>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-left text-sm text-muted">Mientras tanto, puedes <Link to="/catalogo" className="link">armar tu lista de cotización</Link> con las referencias que más usas.</p>
        </div>
      </div>
    </>
  )
}
