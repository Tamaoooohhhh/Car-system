# Cómo funciona CarSystem

> Stack: **React 19 + Vite 8 + Tailwind 4** (frontend), **Cloudflare Pages Functions** (backend/API), **Cloudflare D1** (SQL), **Google Sheets** (catálogo, inventario, campañas, PQR, clientes y cotizaciones), **Groq** (LLM del asistente público y del copiloto interno), **Workers con cron** (recordatorios push). Node ≥ 20.

---

## 1. Vista general de la arquitectura

```
Navegador (React SPA)
  ├─ Tienda pública (/catalogo, /cotizacion, /pago, /compras, /perfil ...)
  ├─ Asistente de chat flotante (AssistantWidget)
  ├─ Demo CRM con datos fijos (/demo)  ← solo demostración, lazy-loaded
  └─ Dashboard de asesores (/dashboard-asesores) ← requiere sesión admin
        │
        │  fetch con Authorization: Bearer (src/lib/api.js)
        ▼
Cloudflare Pages Functions (functions/[[path]].js)  ← TODO el backend vive aquí
  ├─ D1 (SQLite) → cuentas, pedidos, chats, cotizaciones, bloqueos de login
  ├─ Google Sheets API (functions/_lib/google-sheets.js) → catálogo de productos
  ├─ Groq API → LLM del asistente (tools: preparar_solicitud, registrar_caso, derivar_a_asesor)
  └─ Tokens de sesión firmados (HMAC-SHA256), contraseñas PBKDF2-SHA256 (100k iteraciones)

Worker independiente (workers/chat-reminders.js, cron cada 10 min)
  └─ Envía Web Push (workers/web-push.js, cifrado VAPID manual) si un chat lleva 24 h sin mensajes
```

Puntos clave que una IA debe recordar:

- **El backend NO es `server/index.mjs`** para producción. Ese archivo es un servidor Express local de demostración del bot (solo chat). El backend real es `functions/[[path]].js` (Pages Functions).
- **El catálogo de la tienda viene de Google Sheets**, no de `data/*.csv` ni `src/data/catalog.json`. Si Sheets no está configurado, la tienda y el checkout se bloquean (error `catalogo_no_disponible`, HTTP 503).
- **`data/*.csv` → `src/data/*.json`** solo alimentan la **demo CRM** (`/demo`) y el servidor local de demo. `scripts/build-data.mjs` hace esa conversión.
- **El pago es simulado.** Solo se guarda método de pago (`card`/`pse`), nunca datos de tarjeta. Un pedido con `ultimosDigitos === '0002'` se rechaza a propósito (HTTP 402 `pago_rechazado`).
- Rutas desplegadas: **Cloudflare Pages** = `carsystem-demo.pages.dev` (API + tienda). **Firebase Hosting** = `car-system-solution.web.app` (solo la tienda estática; su frontend llama a la API de Pages vía `VITE_API_BASE_URL`, ver `scripts/build-firebase.mjs`).

---

## 2. Raíz del proyecto

| Archivo | Qué es / para qué sirve |
|---|---|
| `package.json` | Scripts y dependencias. Scripts importantes: `dev` (vite + wrangler pages dev en paralelo, puertos 5173/8787), `build` / `build:public` (data + vite build), `build:pages` (build + genera `dist/_routes.json`), `build:firebase` (build con `VITE_API_BASE_URL` apuntando a Pages), `data` (regenera `src/data` desde `data/*.csv`), `verify` (valida datos), `deploy` (Pages) y `deploy:firebase` (hosting). |
| `vite.config.js` | Config de Vite: plugin React, Tailwind 4 (`@tailwindcss/vite`), proxy de `/api` y assets al dev server de Pages (puerto 8787) durante `npm run dev`. |
| `index.html` | HTML raíz de la SPA; carga `src/main.jsx`. |
| `wrangler.jsonc` | Config de Cloudflare Pages: proyecto `carsystem-demo`, output `./dist`, base de datos D1 `carsystem` con binding `DB` (migrations en `migrations/`). |
| `wrangler.reminders.jsonc` | Config del Worker independiente `carsystem-purchase-reminders`: entrypoint `workers/chat-reminders.js`, misma D1 (`DB`), cron `*/10 * * * *`. |
| `.firebaserc` / `firebase.json` | Config de Firebase Hosting (solo hosting estático). |
| `.dev.vars` (no en repo) / `server/.env` | Secretos de desarrollo local: `ADMIN_PASSWORD`, `AUTH_SESSION_SECRET`, `GROQ_API_KEY`, `GOOGLE_SHEETS_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`, `VAPID_*`. |
| `README.md` | Manual de despliegue, secretos y decisiones de seguridad. Léelo antes de tocar auth o Sheets. |
| `data/*.csv` | **Datos de la demo CRM** (ventas, clientes, cotizaciones, interacciones, inventario, pqr, campañas, publicaciones, productos). NO alimentan la tienda real. |
| `dist/` y `demo-dist/` | Builds generados (no editar). `demo-dist` es la demo compilada standalone. |

---

## 3. Frontend — `src/`

### 3.1 Entrada y rutas

- **`src/main.jsx`** — Bootstrap de React, importa fuentes (`@fontsource`) y `src/index.css`.
- **`src/index.css`** — Tailwind 4 + clases utilitarias del proyecto (`btn`, `input`, colores `line`/`muted`).
- **`src/App.jsx`** — Toda la tabla de rutas con `react-router-dom` v7:

| Ruta | Componente | Notas |
|---|---|---|
| `/` | `Inicio` | Home con catálogo y estado de atención |
| `/catalogo` | `Catalogo` | Lista + búsqueda |
| `/catalogo/:sku` | `Producto` | Ficha de producto |
| `/cotizacion` | `Cotizacion` | Formulario de cotización |
| `/pago` | `Pago` | Checkout simulado |
| `/pago/exito/:id` | `PagoExitoso` | Recibo con token |
| `/compras` | `HistorialCompras` | Pedidos del cliente (requiere sesión) |
| `/perfil` | `Perfil` | Cuenta del cliente |
| `/talleres` | `Talleres` | Landing de talleres |
| `/pieza-especifica` | `PiezaEspecifica` | Solicitud de pieza fuera de catálogo |
| `/como-cotizamos`, `/garantia`, `/privacidad` | `ComoCotizamos`, `Garantia`, `Privacidad` | En `Info.jsx` |
| `*` | `NoEncontrada` | 404 |
| `/ingresar` | `AssessorLogin` | Login unificado (admin y clientes) — **fuera del layout público** |
| `/demo/*` | `Demo` (lazy) | CRM demo con datos CSV |
| `/dashboard-asesores/*` | `DashboardAsesores` | Panel protegido (el backend redirige a `/ingresar` si no hay sesión) |

Estructura de `<Route>` anidada: `CatalogProvider > SiteLayout` envuelve las rutas públicas; `SiteLayout` expone el contexto `{ user, setUser, authLoading, authError }` vía `<Outlet context>` que consumen `Perfil` e `HistorialCompras` con `useOutletContext()`.
`ScrollTop` (mismo archivo) hace scroll al top en cada cambio de ruta.

- **`src/components/SiteLayout.jsx`** — Layout público: `<header>` con nav (`NAV`, líneas ~9-14), menú móvil, indicador del carrito (`useQuote().total`), sesión (hace `GET /api/auth/session` al montar, guarda `user`; `salir()` hace `POST /api/auth/logout` y limpia el chat local), `<footer>` con `empresa.horario`. Renderiza `<Outlet />` y **también** monta `AssistantWidget`.

### 3.2 Contextos globales

- **`src/lib/catalog-store.jsx`** — `CatalogProvider` / `useCatalog()`: carga el catálogo desde `GET /api/catalogo` y expone `{ productos, categorias, loading, error, porSku, recargar }`. También exporta `buscarProductos(productos, query)` (búsqueda normalizada por texto). Si la API falla, `error` queda poblado y la UI bloquea el checkout.
- **`src/lib/quote.jsx`** — `QuoteProvider` / `useQuote()`: el "carrito de cotización" (no de compra). Estado `{ items: [{sku, qty}], origen, datos }` persistido en `localStorage` bajo la clave `carsystem.cotizacion.v1`. Métodos: `agregar`, `quitar`, `cantidad`, `tiene`, `datosSet`, `marcarOrigenAsistente` (origen `assistant`), `marcarOrigenPiezaEspecifica` (origen `specific_part`), `limpiar`, `total`. El origen (`web_quote` | `specific_part` | `assistant`) se valida en el backend.
- **`src/lib/demoStore.js`** — Store global de la **demo** (no usar fuera de `/demo`): patrón `useSyncExternalStore` con estado en `localStorage` (`carsystem.demo.v1`). Exporta `useDemo()` y el objeto `demo` con métodos: `nuevaConversacion`, `mensaje`, `derivar`, `marcarManual`, `cerrar`, `crearPedido`, `estadoPedido`, `obtener`, etc.

### 3.3 Librería compartida — `src/lib/`

| Archivo | Contenido |
|---|---|
| `api.js` | Capa de red del frontend. `API_BASE_URL` = `import.meta.env.VITE_API_BASE_URL` (Firebase) o `''` (mismo origen en Pages). `FIREBASE_HOSTS` lista hosts de Firebase para no prefijar ahí. `apiUrl(path)`, `setAuthToken(token)` / `clearAuthToken()` (token en `sessionStorage`, clave `carsystem.auth.session.v1`), `apiFetch(path, options)` (agrega `Authorization: Bearer` si hay token, `credentials: 'omit'`). **Toda llamada a la API del frontend pasa por aquí.** |
| `requests.js` | `enviarSolicitud(path, payload)`: wrapper de `apiFetch` con JSON para enviar cotizaciones y solicitudes de taller. |
| `auth-security.js` | Constantes y validaciones compartidas de auth: `LOGIN_FAILURE_LIMIT = 5`, `LOGIN_LOCKOUT_SECONDS = [60, 180, 300, 600, 3600]`, `isValidPassword(password)` (≥ 8 chars, mayúscula, número, símbolo). Lo usan tanto el frontend como el backend (import compartido). |
| `assistant-chat.js` | Ayudas del chat: `claveAlmacenamientoChat(accountId)` (clave de `sessionStorage`/`localStorage` por cuenta o invitado), `combinarMensajesChat(servidor, locales)` (fusión de historial D1 + mensajes locales, preserva `formularioCotizacion`), `agregarRespuestaChat(mensajes, texto, formularioCotizacion)`. |
| `assistant-faq.js` | `respuestaFAQPublica(texto, ahora)` — respuestas canned (horario, garantía, contacto) para el chat público; `esSolicitudDeAsesor(texto)` (detecta "hablar con un asesor"); `respuestaSinConexion(solicitaAsesor)`. **Se importa en el backend** (`functions/[[path]].js`) para el flujo de `/api/chats`. |
| `horario.js` | `estadoAtencion(date)` → `{ abierto, texto }` según horario de Bogotá (L–V 7:30–18:00, S 7:30–13:00, D y festivos cerrado). También `RELOJES`, `fechaDeReloj`, `enHorario` (para el simulador). Lo usan la web, el asistente y `server/index.mjs`. |
| `catalog.js` | Lee `src/data/catalog.json` (generado). Exporta `productos`, `porSku`, `categorias`, `marcasProducto`, `marcasVehiculo`, `lineasDe(marca)`, `buscarTexto(q)`, `buscarVehiculo({marca,linea,anio})` → `{ compatibles, aConfirmar }`. **Solo para la demo/búsqueda de compatibilidad offline; la tienda real usa `catalog-store`.** |
| `csv.js` | `aCsv(filas)`, `descargarCsv(nombre, filas)` — exportación CSV con BOM (botones de descarga del dashboard/demo). |
| `format.js` | Formateo es-CO: `cop`, `num`, `int`, `pct`, `copCorto`, `fecha`, `minutosLegibles`, `horasLegibles`. |
| `metrics.js` | Motor de la **demo CRM**: lee `src/data/crm.json`, índices (`clientePorId`, `productoPorSku`, `cotizacionPorId`), y cálculos: `resumenGeneral`, `ventasPorSegmento`, `perdidasPorMotivo`, `valorLista`, `cierrePorRespuesta` (`RANGOS_RESPUESTA`), `cierrePorCanal`, `interaccionesEnriquecidas`, `clientesEnriquecidos(reglas)` (`REGLAS = { activoDias: 30, riesgoDias: 60 }`), `campanas`, `inventarioConAlertas`, `totalesInventario`. `FECHA_CORTE = '2026-09-30'`. |

### 3.4 Configuración y datos estáticos

- **`src/config/empresa.js`** — Única fuente de los datos de la empresa: `nombre`, `razonSocial`, `fundacion: 2009`, `sede` (Guayabal, Medellín), `cobertura`, `horario`, `rutas` (motos 10:00 y 15:00), `proposito`, `whatsapp: '573147462515'`, `telefono`, `correo`, `responsableDatos`. Lo usan la web, el prompt del asistente (backend) y `server/index.mjs`.
- **`src/data/catalog.json`** / **`precios.json`** — **generados** por `scripts/build-data.mjs` a partir de `data/productos.csv`. No editar a mano.
- **`src/data/crm.json`** — Datos del CRM demo (fuente de `metrics.js`).

### 3.5 Componentes

- **`src/components/ui.jsx`** — Primitivas de UI compartidas (`IconoCategoria`, `urlsImagenes`, `ImagenProducto`, `GaleriaProducto`, `TarjetaProducto`, `BotonAgregar`, `BloquePieza`, `Contacto`, `Cabecera`). `urlsImagenes(p)` normaliza hasta 3 URLs `https://` separadas por `|` o saltos de línea desde `imagenUrl`/`imageUrl`/`image_url`; `ImagenProducto` y `GaleriaProducto` renderizan en relación 16:9 (`aspect-video`).
- **`src/components/forms.jsx`** — Componentes de formulario reutilizables (campos, errores).
- **`src/components/DashboardAnalytics.jsx`** — Vista de resumen del dashboard: `formatearDuracionMs(ms)` (ms/s/min), balance operativo, tarjetas comparativas y gráfica de latencias recientes (`Chatbot` vs. `Asesor humano`), embudo de conversión por origen, gastos por categoría, top referencias y alertas de inventario/campañas de Sheets.
- **`src/components/DashboardCampaigns.jsx`** — Gestión de campañas (`campanas` en Google Sheets): KPIs agregados (inversión, ventas atribuidas, ROI, alcance/mensajes), tabla con ROI por campaña y formulario de creación/edición.
- **`src/components/AdvisorAssistantPanel.jsx`** — Chat del Copiloto IA exclusivo del dashboard (`POST /api/dashboard/asistente`) con sugerencias rápidas para consultar stock, campañas, PQR y métricas.
- **`src/components/AssistantWidget.jsx`** (~656 líneas) — El asistente de chat flotante, persistente en todas las páginas públicas (no se abre automáticamente al navegar a `/pieza-especifica`). Puntos clave:
  - Estado: `chatVacio()` → `{ id, localId, token, status: 'open', botEnabled, rating, mensajes }`; `normalizarChat(saved)`; `cargarEstadoChat(key, storage)`; `SUGERENCIAS`.
  - Invitado vs. autenticado: el aviso de invitado se oculta para cualquier sesión activa (`!authLoading && !user && !verHistorial`); clientes autenticados persisten en `localStorage` y D1 (`/api/chats`).
  - Sincronización y borrado: al recibir `404` en `GET /api/chats/:id` o al ausentarse de `GET /api/chats`, elimina el chat del historial local y restablece el chat activo.
  - Flujo: `POST /api/chats` → `POST /api/chats/:id/message` → si el backend devuelve `solicitud`, muestra **"Continuar y enviar cotización"** que precarga `useQuote` y navega a `/cotizacion`. `abrirConversacion(conversacion)` recupera un chat con `GET /api/chats/:id?token=...`.
  - Estados especiales: `requiresAdvisor`, `botEnabled: false`, `closeSuggestion`, `status: 'closed'` (calificación 1-5 con `POST /api/chats/:id/rating`).
  - Notificaciones: suscripción Push con `POST /api/chats/:id/push-subscription`; escucha `{ type: 'open-assistant' }` del service worker.

### 3.6 Páginas — `src/pages/`

| Archivo | Qué hace | Conexiones |
|---|---|---|
| `Inicio.jsx` | Home; muestra pasos de cotización, categorías y estado de atención (sin recuadro lateral de catálogo). | `useCatalog()`, `horario.js`, `empresa.js` |
| `Catalogo.jsx` | Catálogo con búsqueda y filtros por categoría. | `useCatalog()`, `buscarProductos()`; agrega al quote |
| `Producto.jsx` | Ficha por `:sku` con compatibilidad y garantía; agrega al quote. | `useCatalog().porSku`, `useQuote` |
| `Cotizacion.jsx` | Formulario de cotización. Exporta `validarDatos(d, { exigirVehiculo })` y `CamposCliente` (reutilizados por el widget). Al enviar: `enviarSolicitud('/api/solicitudes/cotizacion', ...)` → luego limpia `useQuote`. | `quote.jsx`, `requests.js` |
| `Pago.jsx` | Checkout simulado: `validar(f)` local, `Resumen`, datos de envío, método `card`/`pse` (solo últimos 4 dígitos), consentimiento. `POST /api/orders` → `{ id, receiptToken }` → navega a `/pago/exito/:id`. `PagoExitoso` consulta `GET /api/orders/:id?token=...`. | `useQuote`, `api.js` |
| `HistorialCompras.jsx` | Lista de pedidos del cliente logueado. | `GET /api/orders` vía `useOutletContext().user` |
| `Perfil.jsx` | Actualiza nombre, teléfono, correo (confirmando contraseña actual), contraseña y datos del taller. | `GET/PUT /api/auth/profile`, `POST /api/auth/password` |
| `AssessorLogin.jsx` | Login unificado: admin (`grupo-a-14-` / alias `mesa-a-14`) → `/dashboard-asesores`; cliente → `/`. Maneja bloqueo progresivo mostrando `mensajeBloqueo(segundos)`. Lee `?error=` del backend (redirects de formularios HTML). | `POST /api/auth/login` |
| `DashboardAsesores.jsx` (~675 líneas) | Panel protegido con 9 secciones: **Resumen** (`DashboardAnalytics`), **Copiloto IA** (`AdvisorAssistantPanel`), **Campañas** (`DashboardCampaigns`), **Ventas y pedidos** (estado y borrado), **Cotizaciones** (estado y borrado), **Recordatorios** (interruptor global push), **Gastos** (crear/listar), **Productos** (alta/edición en Sheets con imágenes 16:9 y detalle de errores de permisos/encabezados) y **Chats** (tomar, responder, finalizar, reactivar y borrar). | `GET/POST/PUT/DELETE /api/dashboard/*` |
| `Talleres.jsx` | Landing + formulario de registro de taller. | `POST /api/solicitudes/taller` |
| `PiezaEspecifica.jsx` | Solicitud de pieza fuera de catálogo (tarjeta compacta `self-start` que orienta al botón «¿Te ayudamos?»). | `Cabecera` |
| `Info.jsx` | Páginas estáticas: `ComoCotizamos`, `Garantia`, `Privacidad`, `NoEncontrada`. | `empresa.js` |

### 3.7 Demo CRM — `src/demo/` (solo `/demo`, datos fijos, lazy-loaded)

| Archivo | Contenido |
|---|---|
| `Demo.jsx` | Shell con sidebar: `SECCIONES` (11 secciones), `ROLES` (filtro de presentación por rol: gerencia, coordinacion, asesor, bodega, administracion), `datosExportables()` (descarga CSV de la sección visible), `Escenario` (WhatsApp simulado + bandeja en vivo). |
| `WhatsAppSim.jsx` | Simulador de WhatsApp: escribe como cliente, el bot responde, se ve en la bandeja. `Burbuja` por mensaje. Usa `demoStore` y `horario.js` (relojes de prueba). |
| `Bandeja.jsx` | Bandeja de conversaciones: `nombreConv`, `PanelConversaciones`, `DetalleConversacion` (tomar/responder/finalizar), y la sección completa `Bandeja` con `interaccionesEnriquecidas()`. |
| `Clientes.jsx` | Segmentación de clientes con reglas editables (`REGLAS`): `Alerta`, `Expediente`, `Tabla`. |
| `Analitica.jsx` | `Resumen` (KPIs), `Embudo` (cotizaciones), `Respuesta` (tiempos de respuesta y cierre). |
| `Operacion.jsx` | `Campanas`, `Pqr`, `Inventario` (con `inventarioConAlertas`), `Contingencia` (pasos manuales). |
| `Pedidos.jsx` | Tabla de pedidos de la demo (`demo.crearPedido` / `estadoPedido`). |
| `parts.jsx` | Primitivas visuales: `Panel`, `Dato`, `Barras`, `Vacio`, `ProximoSinDato`. |

---

## 4. Backend — `functions/` (Cloudflare Pages Functions)

### 4.1 `functions/[[path]].js` — la API completa (~2139 líneas)

Punto de entrada: **`onRequest({ request, env, next })`** (líneas ~2111-2139). Enrutador:

1. Si la ruta empieza con `/api/` → `handleApi(request, env, url)` + CORS (`originPermitido`, `corsHeaders` con métodos `GET, POST, PUT, DELETE, OPTIONS`; orígenes: Pages, `FIREBASE_ORIGIN = 'https://car-system-solution.web.app'`, localhost).
2. `/asesores` → redirige a `/ingresar`.
3. `/demo/*` → redirige a `/dashboard-asesores/*`.
4. `/dashboard-asesores*` → exige `validSession`; si no, redirige a `/ingresar`.
5. Resto → `next()` (archivos estáticos de `dist/`).

**`handleApi`** (líneas ~2062-2109) enruta así:

| Método + Ruta | Handler | Qué hace |
|---|---|---|
| `POST /api/auth/login` y `POST /api/asesores/login` | `handleAuth(..., 'login')` | Login unificado |
| `POST /api/auth/register` | `handleAuth(..., 'register')` | Registro de cliente (workshop/individual) |
| `GET /api/auth/session`, `GET /api/asesores/sesion` | `handleAuth(..., 'session')` | Sesión actual |
| `GET/PUT /api/auth/profile` | `handleAuth(..., 'profile')` | Perfil del cliente |
| `POST /api/auth/password` | `handleAuth(..., 'password')` | Cambio de contraseña |
| `POST /api/auth/logout` | `handleAuth(..., 'logout')` | Borra cookie |
| `POST /api/solicitudes/cotizacion` | `saveQuoteRequest` | Cotización → D1 + Sheets |
| `POST /api/solicitudes/taller` | `saveWorkshopApplication` | Registro de taller → D1 |
| `GET /api/catalogo` | inline | Lee Sheets (`readProductCatalog`); 503 si falla o no está configurado |
| `GET /api/orders` | `customerOrderHistory` | Pedidos del cliente |
| `POST /api/orders` | `createOrder` | Checkout simulado |
| `GET /api/orders/:uuid` | `getOrderReceipt` | Recibo con `receiptToken` |
| `/api/dashboard/*` | `dashboardApi` | Todo el panel (solo admin) |
| `/api/chats` y `/api/chats/:id/...` | `publicChatApi` | Chat del asistente |
| `POST /api/chat` | `chat(body, env, false)` | Chat interno (requiere sesión; canal dashboard) |
| `GET /api/salud` | inline | Health check (modelo Groq y si hay clave) |

**Constantes de seguridad** (líneas 16-31): `COOKIE = 'carsystem_assessor'`, `SESSION_TTL_SECONDS` (8 h), `PASSWORD_HASH_ITERATIONS` (100 000, máximo de Web Crypto en Workers), `PRICE_PATTERN` / `PRICE_REPLY_PUBLIC` / `PRICE_REPLY_INTERNAL` (anti-invento de precios), `SAFE_HEADERS`, `MIME_TYPES` (para servir estáticos).

**Utilidades internas** (líneas ~117-625): `json()`, `base64Url()`, `decodeBase64Url()`, `hmac()`, `constantTimeEqual()`, `credentialsConfigured()`, `adminCredentials()`, `sessionSecret()`, `cookieValue()`, `bearerToken()`, `validSession()`, `getSession()`, `createSessionToken()`, `createSessionCookie()`, `passwordHash()`, `hashPassword()` / `verifyPassword()`, bloqueo de login (`loginAttemptKey()`, `activeLoginLockout()`, `recordFailedLogin()`, `clearFailedLogin()`), `sessionCookie()`, `requestJson()`, `normalizeProductInput()`, `normalizeCampaignInput()`, `hasResponseMsColumn()`, `summarizeDurations()`, `computeResponseMetrics()`, `escapePromptData()`, `stripMarkdown()` (elimina Markdown y etiquetas internas de respuestas LLM), `summarizeSheetsForAdvisor()` (prioriza `inventario`, `campanas`, `pqr`, `productos` completos + últimos 30 registros de hojas transaccionales), `advisorAssistantChat()`, `validContact()`, `value()`.

**Flujo de auth (`handleAuth`, líneas ~542-801)**: valida `originPermitido`; registro crea `people` + `workshops` (si aplica) + `customer_accounts` + `account_consents` (versión de aviso `'1'`); login admin compara usuario contra `adminCredentials(env).username` **y** el alias `'mesa-a-14'` con `constantTimeEqual`; login de cliente busca `customer_accounts` por email (`COLLATE NOCASE`) y verifica PBKDF2; el bloqueo por intentos fallidos se consulta/registra antes de validar credenciales; emite cookie HttpOnly **y** `sessionToken` (el frontend lo guarda en `sessionStorage` y lo usa como Bearer, necesario porque Firebase y Pages son orígenes distintos). Soporta formularios `x-www-form-urlencoded` (redirige a `/ingresar?error=...`) y JSON.

**`saveQuoteRequest`** (líneas ~364-491): valida datos + consentimiento (`consentimiento === true`), valida SKUs contra Sheets, guarda en D1 (`people`, `data_consents`, `vehicles`, `quote_requests`, `quote_request_items`; piezas sin SKU van con `sku = null` y la descripción) y luego llama `appendQuoteToGoogleSheets` (añade filas a las pestañas `clientes` y `cotizaciones` reutilizando `cliente_id` por teléfono). Si D1 guarda pero Sheets falla, responde 201 con `sheetsSync: false`.

**`saveWorkshopApplication`** (líneas ~493-535): guarda solicitud de taller en `workshops` + `workshop_applications` + consentimiento.

**`createOrder`** (líneas ~842-927): valida items, **revalida precios contra Sheets** (no confía en el precio del cliente), rechaza `ultimosDigitos === '0002'` con 402, guarda `people`, `orders` (con `payment_simulated = 1`, `receipt_token_hash` = HMAC del token), `order_consents`, hace upsert de `products` y `order_items`. Devuelve `{ id, receiptToken }`.

**`dashboardApi`** (líneas ~1205-1546, requiere `requireAdmin`):

| Ruta | Uso |
|---|---|
| `GET/POST /api/dashboard/recordatorios` | Interruptor global de push (`assistant_reminder_settings`) |
| `GET/POST/PUT /api/dashboard/productos` | Lee catálogo completo (`readManagedProductCatalog`); alta/edición (`appendGoogleSheetProduct` / `updateGoogleSheetProduct`), diferenciando `google_sheets_sin_permisos` (403), `google_sheets_encabezados_invalidos` y `detalle` |
| `GET/POST/PUT /api/dashboard/campanas` | Lee y gestiona pestaña `campanas` en Sheets (`readGoogleSheetCampaigns`, `appendGoogleSheetCampaign`, `updateGoogleSheetCampaign`) |
| `POST /api/dashboard/asistente` | Copiloto IA exclusivo de asesores (`advisorAssistantChat`): acceso de solo lectura a todas las pestañas de Sheets y métricas D1, sin tools de escritura, salida en texto plano sin Markdown |
| `GET /api/dashboard/chats` | Bandeja: conversaciones + mensajes + acciones (`take`, `close`, `reopen`, `reply` con cálculo de `response_ms`) + `DELETE /api/dashboard/chats/:id` |
| `GET /api/dashboard/resumen` | KPIs, tiempos de respuesta exactos (`tiemposRespuesta` chatbot vs. asesor), embudo, gastos por categoría, top productos y resumen de Sheets (`inventario`, `campanas`) |
| `GET/DELETE /api/dashboard/pedidos` | Todos los pedidos (`POST /api/dashboard/pedidos/estado`, `DELETE /api/dashboard/pedidos/:id`) |
| `GET/POST/DELETE /api/dashboard/cotizaciones` | Cotizaciones recibidas (`POST /api/dashboard/cotizaciones/estado`, `DELETE /api/dashboard/cotizaciones/:id`) |
| `GET/POST /api/dashboard/gastos` | Gastos (`expenses` y categorías) |

**`publicChatApi`** (líneas ~1139-1360): el chat del widget.
- `GET /api/chats/push-key` → clave VAPID pública (`VAPID_PUBLIC_KEY`).
- `GET /api/chats` (cliente logueado) → conversaciones de la cuenta.
- `POST /api/chats` → crea conversación (UUID + `token` aleatorio; el hash HMAC del token se guarda en `visitor_token_hash`; si hay sesión de cliente, vincula `account_id` y completa el nombre/tipo desde el perfil).
- `GET /api/chats/:id?token=...` → mensajes. Autorización: sesión del dueño **o** token válido (`validChatToken` + `constantTimeEqual` del hash).
- `POST /api/chats/:id/message` → guarda mensaje del cliente; si pide asesor (`esSolicitudDeAsesor`) marca `waiting_advisor`/`requires_advisor`; si hay respuesta FAQ (`respuestaFAQPublica`) la devuelve sin llamar al LLM; si no, arma historial (últimos 28 mensajes) + `memory` (últimos 12 mensajes de las 5 conversaciones previas de la cuenta) + `customerProfile` y llama `chat(body, env, true)`; guarda la respuesta del bot y actualiza `customer_name`/`customer_type` si la tool `preparar_solicitud` los trajo; calcula `closeSuggestion` (agradecimientos / cierre). Si `bot_enabled = 0` (asesor en el chat), solo guarda el mensaje sin responder.
- `POST /api/chats/:id/end` → cierra (`status: 'closed'`, `bot_enabled = 0`).
- `POST /api/chats/:id/rating` → calificación 1-5 + comentario (solo si `closed`).
- `POST/DELETE /api/chats/:id/push-subscription` → registra/borra la suscripción web push en `assistant_push_subscriptions` (upsert por `endpoint`).

**El asistente LLM público/interno (`chat`, líneas ~1949-2060)**: llama a Groq (`GROQ_URL`, modelo `env.GROQ_MODEL` o `openai/gpt-oss-120b`, temperatura 0.3, máx. 900 tokens, hasta 4 iteraciones de tools) y pasa la respuesta por `stripMarkdown()` para devolver solo texto natural plano. En `publicChatApi`, cada respuesta del bot registra `response_ms` en `assistant_messages`. Herramientas:

- **Modo público (widget)** → `PUBLIC_TOOLS`, única tool: **`preparar_solicitud`** — NO registra nada; devuelve `solicitud` y el frontend la precarga en el formulario.
- **Modo interno (bandeja)** → `TOOLS`: **`registrar_caso`** y **`derivar_a_asesor`**.
- `systemPrompt(publicMode, now, products, customerProfile, availabilityMap)` (líneas ~1827-1883): reglas anti-injection, hechos de la empresa, `estadoAtencion` y catálogo vía `catalogPrompt(products, availabilityMap)` (incluye `disponibilidad` cualitativa desde `inventario`, sin cifras exactas de unidades).
- `runTool(name, args, skus, customerProfile)` (líneas ~1885-1947): valida cada tool.
- `priceMatchesCatalog(text, products)` (líneas ~1812-1825): bloquea precios que no coincidan con `precioCop`.
- `toolCallsAllowed(toolCalls, declaredTools)` (`functions/_lib/assistant-policy.js`): rechaza tools fuera de allowlist (403).

### 4.2 `functions/_lib/google-sheets.js`

Autenticación de service account (JWT RS256 firmado con Web Crypto → token OAuth en `accessToken()`, caché en `env`-level no implementada, se firma por request). Exporta:

- `isGoogleSheetsConfigured(env)` — ¿hay `GOOGLE_SHEETS_ID` + email + private key?
- `parseImagenesProducto(raw)` — valida y normaliza hasta 3 URLs `https://` separadas por `|` o saltos de línea (soporta espacios en ruta codificados por `URL`).
- `readProductCatalog(env)` — catálogo público (pestaña `productos`, columnas `A:I` + columna K `imagen_url` o `image_url` si existe).
- `readManagedProductCatalog(env)` — ídem incluyendo `proveedor` (columna J, solo dashboard).
- `appendGoogleSheetProduct(env, product)` / `updateGoogleSheetProduct(env, sku, product)` — alta/edición desde el dashboard (detecta columna K `imagen_url`/`image_url` en `A1:K1`).
- `appendQuoteToGoogleSheets(env, record)` — agrega la cotización a `clientes` y `cotizaciones`.
- `readGoogleSheetCampaigns(env)` / `appendGoogleSheetCampaign(env, campaign)` / `updateGoogleSheetCampaign(env, campanaId, campaign)` — lectura, alta y edición en la pestaña `campanas` (`A:R` o `A:S` con `estado`).
- `readInventoryAvailability(env)` — lee `inventario!A:M` y clasifica disponibilidad cualitativa (`varias unidades disponibles` / `pocas unidades disponibles` / `bajo pedido`).
- `readAllSpreadsheetTabs(env)` — descubre y lee todas las pestañas del spreadsheet (`?fields=sheets.properties.title` + `values:batchGet`) para el copiloto interno.
- `mapProductValues(valueRanges)`, `GoogleSheetsError` (código + status HTTP + `detail`).

Headers de cada pestaña están definidos arriba del archivo (`CLIENT_HEADERS`, `QUOTE_HEADERS`, `PRODUCT_HEADERS`, `PUBLIC_PRODUCT_HEADERS`). Si cambias el orden de columnas en Sheets, actualiza aquí.

### 4.3 `functions/_lib/push-subscription.js`

Validación de suscripciones web push: `isSupportedPushEndpoint(value)` (solo endpoints de FCM/Chrome, Firefox/Mozilla y otros proveedores conocidos) y `normalizePushSubscription(input)` (valida y decodifica base64url de `p256dh` y `auth`).

### 4.4 `functions/_lib/assistant-policy.js`

`toolCallsAllowed(toolCalls, declaredTools)` — guard compartido entre canales: toda tool que el LLM intente usar debe estar declarada en el canal correspondiente. Testeado por `scripts/test-assistant-policy.mjs`.

---

## 5. Workers — `workers/`

### 5.1 `workers/chat-reminders.js`

Worker programado (cron `*/10 * * * *`, config `wrangler.reminders.jsonc`). Flujo de `processDueChatReminders(env, now, fetcher)` (exportada para tests):

1. Lee `assistant_reminder_settings.enabled` (interruptor del dashboard) → si está apagado, termina.
2. Verifica `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` → si faltan, `skipped: 'push_not_configured'`.
3. `dueChats(env, now)`: conversaciones **abiertas**, con suscripción push, cuyo último mensaje del cliente tiene ≥ 24 h (`DAY_MS`).
4. `claimReminder()` reserva el recordatorio en `assistant_push_reminders` con lease de 5 min (`CLAIM_MS`) — evita envíos dobles si el cron se solapa; `isStillDue()` revalida justo antes de enviar; `completeReminder()` o `releaseReminder()` cierran el lease.
5. Para cada suscripción: `sendWebPush(subscription, { title: 'CarSystem: ¿Continuamos?', body: '...', url: '/?asistente=abrir' })`. El payload `url` hace que el service worker abra el asistente.
6. `export default { scheduled(controller, env) }` es el entrypoint.

### 5.2 `workers/web-push.js`

Implementación completa de Web Push (RFC 8291/8292) sin dependencias: `sendWebPush(subscription, payload)` genera claves ECDH efímeras, deriva claves con HKDF (`deriveEncryptionKeys`), cifra AES-128-GCM (`encryptPayload`) y firma la petición con VAPID (ES256, JWT). Utilidades: `decodeBase64Url`, `encodeBase64Url`, `hmac`, `hkdfExpand`, `concatBytes`. Requiere secretos `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.

---

## 6. Service worker del navegador — `public/service-worker.js`

- `push` → muestra la notificación (título, cuerpo, icono `/logo.png`, tag `carsystem-assistant-reminder`, `data.url`).
- `notificationclick` → enfoca una ventana existente y le manda `{ type: 'open-assistant' }` (el `AssistantWidget` lo escucha y se abre), o abre `data.url` en ventana nueva.
- Registrado por el frontend cuando el usuario activa notificaciones (widget y páginas públicas).

---

## 7. Base de datos — `migrations/` (D1 `carsystem`)

| Migración | Contenido |
|---|---|
| `0001_initial.sql` | `people` (nombre, teléfono, email), `data_consents` (purpose `quote_request`/`workshop_registration`, `notice_version`), `vehicles` (marca/línea/año o placa), `quote_requests` (estado `received/in_review/quoted/closed`, source `web_quote/specific_part/assistant`), `quote_request_items` (sku nullable, cantidad 1-999), `workshops`, `workshop_applications` + índices. |
| `0002_accounts_orders_chats.sql` | `customer_accounts` (email, password_hash, customer_type, workshop_id), `products` (precios autoritativos cacheados en D1 al comprar), `orders` (payment_method, payment_simulated, total_cop, receipt_token_hash), `order_items`, `expenses` + categorías, `assistant_conversations` (status `open/waiting_advisor/assigned/closed`, bot_enabled, requires_advisor, rating), `assistant_messages`. |
| `0003_account_consents.sql` | `account_consents` (aceptación de aviso de privacidad por cuenta). |
| `0004_assistant_account_memory.sql` | Índices/soporte para la memoria entre conversaciones del asistente. |
| `0005_quote_request_items_index.sql` | Índice para items de cotización. |
| `0006_login_attempts.sql` | `login_attempts` (bloqueos progresivos de login). |
| `0007_orders_account_created_at.sql` | `account_id` y `created_at` en orders. |
| `0008_purchase_reminders.sql` | `assistant_push_reminders` (leases de recordatorios) y `assistant_reminder_settings`. |
| `0009_assistant_web_push.sql` | `assistant_push_subscriptions` (endpoint único, p256dh, auth). |
| `0010_reminder_stages.sql` | Etapas de recordatorio (10 h y 20 h) en `assistant_push_reminder_stages` y `assistant_push_stage_log`. |
| `0011_response_times.sql` | Columna `response_ms` en `assistant_messages` para medir latencias exactas de chatbot y asesor. |

Convención: los writes se hacen con `env.DB.batch([...])` (transacciones); todas las consultas usan prepared statements `.bind()`.

---

## 8. Servidor local de demo — `server/index.mjs`

Servidor **Express** en el puerto 8787 (solo para demo local del bot, no producción):

- Lee `server/catalog.json` (generado) y `server/.env` (`GROQ_API_KEY`, `GROQ_MODEL`).
- Reutiliza `estadoAtencion()` y `empresa` de `src/`.
- `catalogoParaPrompt()` y `sistema(fecha)` arman el prompt del recepcionista (versión demo, similar al de Pages).
- Expone el endpoint de chat para el simulador de WhatsApp de la demo. **No** toca D1 ni Sheets.

---

## 9. Scripts de build, verificación y tests — `scripts/`

| Script | Qué hace |
|---|---|
| `build-data.mjs` | `data/*.csv` (con `papaparse`) → `src/data/catalog.json` (productos + mapas de compatibilidad por SKU en `VEHICLES`, hardcodeado en el script), `src/data/precios.json` y `server/catalog.json`. Correr con `npm run data`. |
| `build-pages.mjs` | Escribe `dist/_routes.json` para Cloudflare Pages: incluye `/api/*`, `/asesores`, `/dashboard-asesores`, `/demo` (todo lo demás es estático puro). |
| `build-firebase.mjs` | Corre `vite build` con `VITE_API_BASE_URL=https://carsystem-demo.pages.dev` para que el frontend de Firebase llame a la API de Pages. |
| `verify-data.mjs` | Valida consistencia de los datos de la demo (`npm run verify`). |
| `test-assistant-policy.mjs` | Tests de la allowlist de tools (`assistant-policy.js`). |
| `test-auth-security.mjs` | Tests de hash PBKDF2, bloqueo de login y `isValidPassword`. |
| `test-bot.mjs` | Tests del prompt/lógica del bot del servidor demo. |
| `test-chat-reminders.mjs` | Tests del worker de recordatorios (con fetcher/D1 simulados). |
| `test-google-sheets.mjs` | Prueba credenciales y lectura/escritura de Sheets contra el real. |
| `../github/workflows/deploy.yml` | CI/CD de GitHub Actions (despliegue). |

---

## 10. Flujos end-to-end (cómo se conecta todo)

**Cotización desde la web**: `/catalogo` → agrega piezas a `useQuote` (localStorage) → `/cotizacion` (valida con `validarDatos`) → `enviarSolicitud('/api/solicitudes/cotizacion')` → `saveQuoteRequest` valida SKUs contra Sheets → guarda en D1 (`people`, `vehicles`, `quote_requests`, `quote_request_items`) → `appendQuoteToGoogleSheets` añade filas a `clientes`/`cotizaciones` → el asesor la ve en `DashboardAsesores` (`GET /api/dashboard/cotizaciones`).

**Cotización desde el chat**: mensaje en `AssistantWidget` → `POST /api/chats/:id/message` → FAQ local o `chat()` de Groq → si el LLM llama `preparar_solicitud` → el backend devuelve `solicitud` → el widget la vuelca en `useQuote` (origen `assistant`, consentimiento desmarcado a propósito) y muestra "Continuar y enviar cotización" → mismo flujo de arriba. Nada queda registrado hasta que la persona envía el formulario.

**Compra**: `/pago` → `POST /api/orders` (precios revalidados contra Sheets; `0002` = rechazo simulado) → D1 (`orders`, `order_items`, upsert `products`) → `{ id, receiptToken }` → `/pago/exito/:id` (recibo con token) → visible en `/compras` (`GET /api/orders`) y en el dashboard.

**Chat con asesor humano**: cliente pide asesor o el LLM llama `derivar_a_asesor` → `status = waiting_advisor` → aparece en la bandeja del dashboard → asesor "toma" la conversación (`bot_enabled = 0`) y responde (mensajes guardados en D1) → finaliza (`closed`) → el cliente califica (`rating` 1-5).

**Recordatorio de chat**: cliente activa notificaciones → `POST /api/chats/:id/push-subscription` → 24 h sin mensajes → cron del Worker → push cifrado → service worker muestra la notificación → clic → `open-assistant` → el widget se abre.

**Login**: `/ingresar` → `POST /api/auth/login` → admin → cookie + Bearer → `/dashboard-asesores` (el middleware de `onRequest` revalida la sesión en cada navegación); cliente → cookie + Bearer → `/` (el `SiteLayout` consulta `/api/auth/session` para el encabezado).

---

## 11. Secretos y variables de entorno

| Variable | Dónde | Uso |
|---|---|---|
| `ADMIN_PASSWORD` | Pages secret / `.dev.vars` | Contraseña del usuario admin (`grupo-a-14-`, alias `mesa-a-14`) |
| `AUTH_SESSION_SECRET` | Pages secret / `.dev.vars` | Clave HMAC de tokens de sesión y hashes (chat token, receipt token) |
| `GROQ_API_KEY` | Pages secret / `server/.env` | LLM del asistente |
| `GROQ_MODEL` | opcional | Modelo alternativo (default `openai/gpt-oss-120b`) |
| `GOOGLE_SHEETS_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | Pages secrets | Catálogo y sincronización de cotizaciones |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Worker + Pages | Web push de recordatorios |
| `VITE_API_BASE_URL` | build (solo Firebase) | URL de la API para el frontend servido por Firebase |

Nunca usar `VITE_*` para secretos: todo lo `VITE_` se incluye en el bundle público.

---

## 12. Convenciones y trampas frecuentes

- **Idioma**: todo el código, comentarios y UI están en español (Colombia). Formato de dinero `es-CO` (`format.js`).
- **Comentarios útiles**: muchos archivos explican su rol en la primera línea (p. ej. `server/index.mjs`, `Demo.jsx`, `empresa.js`). Léelos.
- **El catálogo tiene dos fuentes**: `catalog-store.jsx` (API/Sheets, tienda real) vs `catalog.js` (JSON estático, demo y compatibilidad offline). No mezclar.
- **Testing del backend local**: `npm run dev` levanta Vite (5173) y `wrangler pages dev dist` (8787); Vite hace proxy de `/api` al 8787. Las migraciones locales se aplican con `npx wrangler d1 migrations apply carsystem --local`.
- **Al agregar una ruta de API nueva**: registrarla en `handleApi` (y en `dashboardApi` si es del dashboard), recordar CORS (`originPermitido`) y que Pages solo invoca Functions en las rutas listadas en `dist/_routes.json` (`/api/*` está incluido siempre).
- **Al agregar una tabla nueva**: nueva migración en `migrations/` con nombre `NN_descripcion.sql` y aplicarla con wrangler antes de desplegar.
- **Los mensajes del asistente tienen límites**: cuerpo del mensaje 600 chars, historial 28 mensajes al LLM, memoria 12, payload máx 60 KB (`requestJson`).
- **`data/*.csv` solo se lee en build time** (`build-data.mjs`); editar los CSV exige volver a correr `npm run data` (o `build`).
