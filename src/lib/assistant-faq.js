import { empresa } from '../config/empresa.js'
import { estadoAtencion } from './horario.js'

const MENSAJE_SIN_ASESORES =
  'Ahora mismo no hay asesores conectados en el chat, pero yo puedo ayudarte: puedo revisar el catálogo, darte precios y compatibilidad por referencia, registrarte una solicitud de cotización con su código de seguimiento y consultar el estado de una solicitud que ya tengas. Dime qué necesitas y lo resolvemos.'

function normalizarPregunta(texto) {
  return texto
    .toLocaleLowerCase('es')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

export function mensajeSinAsesores() {
  return MENSAJE_SIN_ASESORES
}

export function respuestaFAQPublica(texto, ahora = new Date()) {
  const pregunta = normalizarPregunta(texto)

  const contieneConsultaDeProducto =
    /\b[a-z]{1,4}[- ]?\d{2,6}[a-z0-9]*\b/i.test(pregunta)
    || /\b(?:precio|cuesta|vale|disponibilidad|stock|cotiz\w*|repuesto|pieza|amortiguador|pastillas|disco|filtro|bateria|alternador|radiador|kit)\b/.test(pregunta)

  if (contieneConsultaDeProducto) return null

  const preguntaPorHorario =
    /\bhorarios?\b|\bhorario de atencion\b|\batienden\b|\batencion\b/.test(pregunta)
    || /\b(?:a que hora|hasta que hora|cuando)\s+(?:abren|atienden|cierran)\b/.test(pregunta)
    || /\b(?:estan?|esta|estoy)\s+(?:abiertos?|abiertas?|atendiendo)\b/.test(pregunta)

  if (preguntaPorHorario) {
    const horario = empresa.horario
      .map(({ dias, horas }) => `${dias}: ${horas}`)
      .join('; ')
    const respuesta = `Nuestro horario de atención es: ${horario}.`
    const consultaEstadoActual = /\b(?:ahora|en este momento|abierto|abierta|cerrado|cerrada)\b/.test(pregunta)

    return consultaEstadoActual
      ? `${respuesta} ${estadoAtencion(ahora).texto}`
      : respuesta
  }

  const preguntaPorEnvio =
    /\b(?:envios?|envian|entrega\w*|domicilio|llegan|despacho|guia|trasporte|transporte|demora|tiempo de entrega|cuanto tarda\w*|dias)\b/.test(pregunta)
    || /\b(?:hacen|realizan)\s+envios?\b/.test(pregunta)
    || /\b(?:envian|entregan|llegan|despachan)\b/.test(pregunta)

  if (preguntaPorEnvio) {
    return 'Realizamos envíos a todo el país y despachamos el mismo día para compras confirmadas antes de la 1:00 p. m. (hora de Medellín). En Medellín y su área metropolitana también puedes recoger directamente en nuestro punto. El costo y el plazo exacto de tu envío lo confirma un asesor al cotizar; si quieres, preparo tu solicitud ahora mismo con tu dirección y referencias.'
  }

  const preguntaPorPago =
    /\b(?:formas de pago|metodos de pago|como pago|puedo pagar|tarjeta|tarjetas|transferencia|nequi|daviplata|pse|efectivo|contraentrega|wompi|addi|financiacion|cuotas)\b/.test(pregunta)
    || /\b(?:aceptan|reciben)\b.{0,30}\b(?:tarjeta|transferencia|efectivo|nequi|daviplata|pse|contraentrega)\b/.test(pregunta)

  if (preguntaPorPago) {
    return 'Aceptamos tarjeta, transferencia, PSE y efectivo en tienda. También puedes pagar en línea desde el sitio al confirmar tu pedido. Para ventas a talleres estudiamos condiciones de crédito: déjame tus datos con la solicitud de cotización y un asesor te contacta cuando esté disponible para revisarlas.'
  }

  const preguntaPorGarantia =
    /\b(?:garantias?|garantizado\w*|defectuoso|defecto|falla|no funciona|reclamo|devoluc\w*|cambio\w*|devolver|devuelvo)\b/.test(pregunta)
    || /\b(?:la garantia|cuanto dura la garantia)\b/.test(pregunta)

  if (preguntaPorGarantia) {
    return 'Todos los repuestos del catálogo tienen garantía y los meses exactos aparecen en cada producto (por ejemplo, 3, 6 o 12 meses según la referencia). La garantía cubre defectos de fábrica; si una pieza presenta una falla, escríbenos aquí con tu código de referencia y lo revisamos con el equipo.'
  }

  const preguntaPorUbicacion =
    /\b(?:donde|ubicacion|ubicados|direccion|tienda fisica|sucursal|punto de venta|bodega|guayabal)\b/.test(pregunta)
    || /\b(?:como llego|donde quedan)\b/.test(pregunta)

  if (preguntaPorUbicacion) {
    const respuesta = empresa.sede
      ? `Atendemos en ${empresa.sede}.`
      : 'Atendemos en Guayabal, Medellín.'
    return `${respuesta} Si prefieres, puedo ayudarte con el catálogo y preparar tu solicitud de cotización sin que tengas que desplazarte.`
  }

  const consultaTelefonoPropio =
    /\b(?:mi|no recuerdo|ultimos?\s*4|digitos?|anteriores?)\b/.test(pregunta)
    && /\b(?:telefono|numero|celular)\b/.test(pregunta)

  const preguntaPorContacto =
    !consultaTelefonoPropio
    && /\b(?:whatsapp|celular|telefono|numero|contacto|contactar|correo|email|linea)\b/.test(pregunta)
    && !/\b(?:asesor|persona|humano|agente|equipo)\b/.test(pregunta)

  if (preguntaPorContacto) {
    return 'Todo lo puedes resolver directamente aquí en la web: puedo consultar el catálogo, darte precios y disponibilidad al instante, registrar tu cotización y hacerle seguimiento. Si en algún momento prefieres atención personalizada, solo dime que quieres hablar con un asesor y el equipo continuará contigo por este mismo chat.'
  }

  const preguntaPorSolicitudes =
    /\b(?:codigo de referencia|referencia de solicitud|estado de (?:mi|una|la) (?:solicitud|cotizacion|pedido)|donde veo|consultar (?:mi|una|la) (?:solicitud|cotizacion|pedido))\b/.test(pregunta)
    || /\b(?:mi|una|la)\s+(?:solicitud|cotizacion|pedido)\b.{0,40}\b(?:estado|codigo|ref\.?)\b/.test(pregunta)

  if (preguntaPorSolicitudes) {
    return 'Puedo consultar el estado de tus solicitudes de cotización conmigo mismo. Si tienes tu cuenta iniciada las reviso directamente; si no, necesito el código de referencia de 8 caracteres que te di al registrar la solicitud (por ejemplo, AB12CD34). ¿Tienes el código a la mano?'
  }

  return null
}

export function esSolicitudDeAsesor(texto) {
  const pregunta = normalizarPregunta(texto)
  if (/\b(?:puedes|puede|podrias|tienen|cual|cuanto|precio|disponibilidad|stock|sku|referencia|cotizar)\b/.test(pregunta)
    && /\b[a-z]{1,4}[- ]?\d{2,6}[a-z0-9]*\b/i.test(pregunta)) {
    return false
  }
  return /^(?:quiero|necesito|prefiero|busco|quisiera)?\s*(?:hablar|comunicar\w*|pasar\w*|atencion)?\s*(?:con\s+)?(?:un\s+|una\s+)?(?:asesor(?:a)?|humano(?:a)?|persona real|persona de verdad|alguien real|representante|agente|operador)\b/.test(pregunta)
    || /\b(?:me\s+)?(?:quiero|quisiera|necesito|prefiero|busco|me gustaria|puedo|puedes|puede|podrias|podria|podrian)\b.{0,50}\b(?:hablar|comunicar\w*|conversar|contactar\w*|pasar\w*|atender\w*|ayud\w*|asistencia|atencion)\b.{0,40}\b(?:persona|alguien|asesor|agente|equipo)\b/.test(pregunta)
    || /\b(?:que me contacten|que me llamen|llamarme|contactenme)\b/.test(pregunta)
}

export function respuestaSinConexion(solicitaAsesor = false) {
  if (solicitaAsesor) {
    return 'Entiendo que prefieres hablar con un asesor. Ahora mismo no pude conectar con el chat para avisarle; intenta enviarme el mensaje otra vez en un momento y lo paso al equipo.'
  }
  return 'Perdona, no logré conectar con el chat para responderte. Inténtalo de nuevo en un momento; si prefieres atención de una persona, dímelo y dejaré esta conversación en la bandeja del equipo.'
}
