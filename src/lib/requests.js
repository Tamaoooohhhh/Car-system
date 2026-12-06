import { apiFetch } from './api.js'

export async function enviarSolicitud(path, payload) {
  const response = await apiFetch(path, {
    method: 'POST',
    body: JSON.stringify(payload),
  })

  const data = await response.json().catch(() => null)
  if (!response.ok || !data?.ok || typeof data.id !== 'string') {
    const messages = {
      almacenamiento_no_configurado: 'El servicio de solicitudes aún no está configurado. Inténtalo más tarde.',
      datos_invalidos: 'Revisa los datos del formulario e inténtalo de nuevo.',
      origen_invalido: 'No se pudo enviar la solicitud desde este sitio.',
    }
    throw new Error(messages[data?.error] || 'No se pudo guardar la solicitud. Inténtalo de nuevo.')
  }
  return data
}
