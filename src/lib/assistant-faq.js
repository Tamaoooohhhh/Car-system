import { empresa } from '../config/empresa.js'
import { estadoAtencion } from './horario.js'

function normalizarPregunta(texto) {
  return texto
    .toLocaleLowerCase('es')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

export function respuestaFAQPublica(texto, ahora = new Date()) {
  const pregunta = normalizarPregunta(texto)

  const preguntaPorHorario =
    /\bhorarios?\b|\bhorario de atencion\b|\batienden\b|\batencion\b/.test(pregunta)
    || /\b(?:a que hora|hasta que hora|cuando)\s+(?:abren|atienden|cierran)\b/.test(pregunta)
    || /\b(?:estan?|esta|estoy)\s+(?:abiertos?|abiertas?|atendiendo)\b/.test(pregunta)

  if (!preguntaPorHorario) return null

  const horario = empresa.horario
    .map(({ dias, horas }) => `${dias}: ${horas}`)
    .join('; ')
  const respuesta = `Nuestro horario de atención es: ${horario}.`
  const consultaEstadoActual = /\b(?:ahora|en este momento|abierto|abierta|cerrado|cerrada)\b/.test(pregunta)

  return consultaEstadoActual
    ? `${respuesta} ${estadoAtencion(ahora).texto}`
    : respuesta
}

export function esSolicitudDeAsesor(texto) {
  const pregunta = normalizarPregunta(texto)
  return /\b(?:asesor(?:a)?|humano(?:a)?|persona real|persona de verdad|persona de carne y hueso|alguien real|representante|agente|operador)\b/.test(pregunta)
    || /\b(?:me\s+)?(?:quiero|quisiera|necesito|prefiero|busco|me gustaria|puedo|puedes|puede|podrias|podria|podrian)\b.{0,50}\b(?:hablar|comunicar\w*|conversar|contactar\w*|pasar\w*|atender\w*|ayud\w*|asistencia|atencion)\b.{0,40}\b(?:persona|alguien|asesor|agente|equipo)\b/.test(pregunta)
    || /\b(?:que me contacten|que me llamen|llamarme|contactenme)\b/.test(pregunta)
}

export function respuestaSinConexion(solicitaAsesor = false) {
  if (solicitaAsesor) {
    return 'Entiendo que prefieres hablar con un asesor. Ahora mismo no pude conectar con el chat para avisarle; intenta enviarme el mensaje otra vez en un momento y lo paso al equipo.'
  }
  return 'Perdona, no logré conectar con el chat para responderte. Inténtalo de nuevo en un momento; si prefieres atención de una persona, dímelo y dejaré esta conversación en la bandeja del equipo.'
}
