const BOLD_SCRIPT_URL = 'https://checkout.bold.co/library/boldPaymentButton.js'

let scriptPromise = null

export function loadBoldCheckout() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Bold Checkout solo está disponible en el navegador.'))
  }
  if (typeof window.BoldCheckout === 'function') {
    return Promise.resolve(window.BoldCheckout)
  }
  if (scriptPromise) return scriptPromise

  scriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${BOLD_SCRIPT_URL}"]`)
    let settled = false

    const finish = () => {
      if (settled) return
      if (typeof window.BoldCheckout === 'function') {
        settled = true
        resolve(window.BoldCheckout)
      }
    }

    const fail = (message) => {
      if (settled) return
      settled = true
      scriptPromise = null
      reject(new Error(message))
    }

    const onLoadedEvent = () => finish()
    window.addEventListener('boldCheckoutLoaded', onLoadedEvent, { once: true })

    const timeout = window.setTimeout(() => {
      window.removeEventListener('boldCheckoutLoaded', onLoadedEvent)
      fail('No se pudo cargar la pasarela de pagos Bold. Verifica tu conexión o desactiva bloqueadores de scripts.')
    }, 12000)

    const handleLoad = () => {
      finish()
      if (!settled) {
        window.setTimeout(() => {
          finish()
          if (!settled) {
            window.clearTimeout(timeout)
            fail('La pasarela Bold se cargó de forma incompleta. Intenta recargar la página.')
          } else {
            window.clearTimeout(timeout)
          }
        }, 300)
      } else {
        window.clearTimeout(timeout)
      }
    }

    if (existing) {
      existing.addEventListener('load', handleLoad, { once: true })
      existing.addEventListener('error', () => {
        window.clearTimeout(timeout)
        fail('No se pudo conectar con la pasarela de pagos Bold.')
      }, { once: true })
      return
    }

    const script = document.createElement('script')
    script.src = BOLD_SCRIPT_URL
    script.async = true
    script.onload = handleLoad
    script.onerror = () => {
      window.clearTimeout(timeout)
      fail('No se pudo conectar con la pasarela de pagos Bold.')
    }
    document.head.appendChild(script)
  })

  return scriptPromise
}
