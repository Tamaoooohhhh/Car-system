import { useState } from 'react'
import { Camera } from 'lucide-react'
import { Cabecera } from '../components/ui.jsx'
import { Consentimiento, Envio, Field, inputProps } from '../components/forms.jsx'
import { CamposCliente, validarDatos } from './Cotizacion.jsx'
import { useQuote } from '../lib/quote.jsx'
import { porSku } from '../lib/catalog'
import { empresa } from '../config/empresa.js'

const inicial = { nombre: '', tipo: '', marca: '', linea: '', anio: '', placa: '', telefono: '', correo: '', notas: '', consentimiento: false }

export default function PiezaEspecifica() {
  const quote = useQuote()
  const [datos, setDatos] = useState(inicial)
  const [pieza, setPieza] = useState('')
  const [errores, setErrores] = useState({})
  const set = (p) => setDatos((d) => ({ ...d, ...p }))

  const validar = () => {
    const e = validarDatos(datos)
    if (!pieza.trim()) e.pieza = 'Describe la pieza o escribe su referencia.'
    setErrores(e)
    return Object.keys(e).length === 0
  }
  const enviar = () => {
    const renglones = [
      ...quote.items.map((item) => {
        const producto = porSku(item.sku)
        return `- ${item.qty} x ${producto.producto} (${producto.sku})`
      }),
      `- Pieza por consultar: ${pieza.trim()}`,
    ]
    const vehiculo = [datos.marca, datos.linea, datos.anio].filter(Boolean).join(' ')
    const contacto = [datos.telefono, datos.correo].filter(Boolean).join(' · ')
    const texto = [
      'Hola, quisiera cotizar estos repuestos:',
      ...renglones,
      `Cliente: ${datos.nombre.trim()} (${datos.tipo === 'taller' ? 'taller' : 'particular'})`,
      contacto && `Contacto: ${contacto}`,
      (vehiculo || datos.placa) && `Vehículo: ${[vehiculo, datos.placa && `placa ${datos.placa}`].filter(Boolean).join(' · ')}`,
      datos.notas.trim() && `Detalles: ${datos.notas.trim()}`,
    ].filter(Boolean).join('\n')
    window.location.assign(`https://wa.me/${empresa.whatsapp}?text=${encodeURIComponent(texto)}`)
  }

  return (
    <>
      <Cabecera titulo="¿Necesitas un artículo en específico? Escríbenos">
        Somos distribuidores: si la pieza no está en el catálogo, un asesor la consulta con los proveedores. El precio, la disponibilidad y el plazo se confirman en la cotización; no se aseguran de antemano.
      </Cabecera>
      <div className="wrap py-10 grid gap-12 lg:grid-cols-[0.8fr_1.2fr]">
        <div className="grid gap-6 self-start">
          <h2 className="text-2xl">Cómo ayudarnos a encontrarla</h2>
          <ul className="grid gap-4 text-muted">
            <li><strong className="text-ink">La referencia</strong>, si la conoces: está en la pieza o en el manual del vehículo.</li>
            <li><strong className="text-ink">El vehículo</strong>: marca, línea, año y, si puedes, la placa.</li>
            <li className="flex gap-3"><Camera size={20} className="shrink-0 mt-1 text-teal-ink" aria-hidden="true" /><span><strong className="text-ink">Una foto de la pieza.</strong> Esta página aún no permite adjuntar imágenes; describe la pieza o escribe su referencia en el formulario.</span></li>
          </ul>
          {quote.items.length > 0 && <div className="rounded-lg border border-line bg-white p-4">
            <h3 className="font-semibold">También cotizaremos lo que tienes en el carrito</h3>
            <ul className="mt-2 space-y-1 text-sm text-muted">{quote.items.map((item) => {
              const product = porSku(item.sku)
              return <li key={item.sku}>{item.qty} × {product.producto} ({product.sku})</li>
            })}</ul>
          </div>}
        </div>
        <form className="grid gap-6 bg-paper border border-line rounded-xl p-6 md:p-8" onSubmit={(e) => e.preventDefault()} noValidate>
          <Field id="pieza" label="¿Qué pieza necesitas?" error={errores.pieza} hint="Nombre, referencia o descripción">
            <textarea {...inputProps('pieza', errores.pieza)} rows={3} value={pieza} onChange={(e) => setPieza(e.target.value)} />
          </Field>
          <CamposCliente datos={datos} set={set} errores={errores} notasLabel="Otros detalles (opcional)" />
          <Consentimiento checked={datos.consentimiento} onChange={(v) => set({ consentimiento: v })} error={errores.consentimiento} />
          <Envio onEnviar={enviar} onValidar={validar} etiqueta="Continuar por WhatsApp" />
        </form>
      </div>
    </>
  )
}
