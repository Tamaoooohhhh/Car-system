<div align="center">

# 🚗 CarSystem

**Sistema comercial integral para un distribuidor de repuestos automotrices**

Tienda web + asistente inteligente + CRM de operaciones, sobre infraestructura serverless.

[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](https://react.dev)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Cloudflare Pages](https://img.shields.io/badge/Cloudflare_Pages-Functions-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/pages/)
[![Cloudflare D1](https://img.shields.io/badge/Cloudflare_D1-SQLite-D20014?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/d1/)
[![Groq](https://img.shields.io/badge/Groq-LLM-F55036)](https://groq.com)

</div>

---

CarSystem digitaliza el ciclo completo de venta de repuestos: el cliente explora un catálogo en vivo, cotiza piezas con o sin sesión, compra con pago simulado y conversa con un asistente que prepara solicitudes reales. El equipo comercial opera desde un dashboard protegido con bandeja de chats, pedidos, cotizaciones y gastos — todo persistido en **Cloudflare D1** y sincronizado con **Google Sheets**.

## ✨ Capacidades

| Módulo | Descripción |
|---|---|
| 🛒 **Catálogo en vivo** | Productos y precios leídos directamente de Google Sheets (`productos`, columnas `A:K` con `image_url` / `imagen_url`), con galería de imágenes 16:9 servidas desde un bucket público de Cloudflare R2. Si la fuente no está disponible, la tienda lo indica en lugar de mostrar datos desactualizados. |
| 📝 **Cotizaciones** | Carrito de cotización con tres orígenes (web, pieza específica, asistente). Cada envío guarda persona, vehículo, consentimiento de datos y artículos en D1, y agrega filas a las pestañas `clientes` y `cotizaciones` de Sheets. |
| 💳 **Compras simuladas** | Checkout con tarjeta o PSE. Solo se persiste método de pago y estado: nunca números de tarjeta, vencimientos ni códigos. Recibo verificable por token firmado. |
| 🤖 **Asistente con LLM** | Chat flotante alimentado por Groq en texto natural plano (sin Markdown). Usa herramientas validadas en servidor, consulta disponibilidad cualitativa desde `inventario` sin exponer cifras exactas de unidades, nunca inventa precios y prepara el formulario de cotización para que la persona confirme y envíe. |
| 👥 **Bandeja humana** | El asesor toma la conversación (el bot se calla), responde, finaliza, reactiva o elimina chats (borrándolos tanto de D1 como del historial del cliente). El cliente califica la atención al cierre. |
| 🔔 **Recordatorios push** | Si una conversación abierta lleva 10 h o 20 h sin respuesta, un Worker programado envía notificaciones web cifradas (VAPID) en dos etapas para retomar el asistente. Control global desde el dashboard. |
| 🔐 **Cuentas y seguridad** | Registro unificado de clientes y talleres, sesiones firmadas (8 h), contraseñas con PBKDF2-SHA-256 (100 000 iteraciones) y bloqueo progresivo ante intentos fallidos (1 → 3 → 5 → 10 min → 1 h). |
| 📊 **Dashboard de asesores** | Analítica operativa con tiempos exactos de respuesta en `ms`/`s` (Chatbot vs. Asesor humano), embudo de conversión, Copiloto IA interno (consulta todas las pestañas de Sheets y D1 con protección anti-injection), gestión de campañas (`campanas` en Sheets), pedidos, cotizaciones (con borrado), gastos, catálogo e interruptor de recordatorios. |

## 🏗️ Arquitectura

```
┌─────────────────────────── Navegador (React SPA) ───────────────────────────┐
│  Tienda (/catalogo, /cotizacion, /pago)   Asistente flotante   /perfil      │
│  Dashboard protegido (/dashboard-asesores)     Demo CRM (/demo)            │
└──────────────────────────────────┬──────────────────────────────────────────┘
                                   │ fetch + Authorization: Bearer
                                   ▼
┌──────────────────── Cloudflare Pages Functions ─────────────────────────────┐
│  functions/[[path]].js → auth · pedidos · cotizaciones · chats · dashboard  │
└──────┬──────────────────────┬──────────────────────┬────────────────────────┘
       ▼                      ▼                      ▼
   Cloudflare D1        Google Sheets API          Groq API
   (cuentas, pedidos,   (catálogo de productos     (asistente con tools
   chats, cotizaciones, editable por el dashboard)  y memoria de conversación)
   gastos, bloqueos)
                                   ▲
┌──────────── Worker programado (cron 10 min) ────────────────────────────────┐
│  workers/chat-reminders.js → Web Push cifrado (workers/web-push.js)         │
└─────────────────────────────────────────────────────────────────────────────┘
```

> 📘 **Guía técnica completa:** consulta [`Como funciona CarSystem.md`](./Como%20funciona%20CarSystem.md) — mapa archivo por archivo de funciones, conexiones y flujos end-to-end, pensado para orientar a personas o agentes de IA sin leer el proyecto desde cero.

## 🚀 Inicio rápido

```bash
npm install
npx wrangler d1 migrations apply carsystem --local   # esquema D1 local
npm run dev
```

| Servicio | URL |
|---|---|
| Tienda | `http://localhost:5173` |
| API de Pages Functions | `http://localhost:8787` (Vite hace proxy de `/api`) |
| Login unificado | `/ingresar` |
| Dashboard protegido | `/dashboard-asesores` |
| Demo CRM | `/demo` |

Crea `.dev.vars` en la raíz para habilitar login y el asistente:

```dotenv
ADMIN_PASSWORD=usa-una-clave-segura-de-prueba
AUTH_SESSION_SECRET=una-clave-aleatoria-de-al-menos-32-caracteres
GROQ_API_KEY=tu-clave-de-groq
```

El usuario administrativo predeterminado es `grupo-a-14-` (alias `mesa-a-14`). Ninguna de estas claves se incluye en el código público ni en el repositorio.

## ☁️ Despliegue

### Cloudflare Pages (API + tienda)

```bash
npx wrangler d1 migrations apply carsystem --remote
npx wrangler pages secret put ADMIN_PASSWORD --project-name=carsystem-demo
npx wrangler pages secret put AUTH_SESSION_SECRET --project-name=carsystem-demo
npx wrangler pages secret put GROQ_API_KEY --project-name=carsystem-demo
npm run deploy        # build + publicación en carsystem-demo.pages.dev
```

Si la base aún no existe: `npx wrangler d1 create carsystem` y copia su `database_id` en `wrangler.jsonc`.

### Google Sheets (catálogo)

Configura en los secretos de Pages `GOOGLE_SHEETS_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL` y `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` (en local van en `.dev.vars`; si copias la clave con `\n` escapados, el backend los convierte en saltos de línea). La tienda y el checkout fallan explícitamente cuando Sheets no responde: nunca presentan datos locales antiguos como actuales.

### Recordatorios push (Worker aparte)

```bash
npx wrangler d1 migrations apply carsystem --remote
npx wrangler deploy --config wrangler.reminders.jsonc
npx wrangler secret put VAPID_PUBLIC_KEY  --config wrangler.reminders.jsonc
npx wrangler secret put VAPID_PRIVATE_KEY --config wrangler.reminders.jsonc
npx wrangler secret put VAPID_SUBJECT     --config wrangler.reminders.jsonc
npx wrangler pages secret put VAPID_PUBLIC_KEY --project-name=carsystem-demo
```

Genera el par de claves VAPID con Node:

```bash
node --input-type=module -e "import { webcrypto } from 'node:crypto'; const pair = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']); const jwk = await webcrypto.subtle.exportKey('jwk', pair.privateKey); const publicKey = Buffer.from([4, ...Buffer.from(jwk.x, 'base64url'), ...Buffer.from(jwk.y, 'base64url')]).toString('base64url'); console.log(JSON.stringify({ VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: jwk.d }, null, 2))"
```

Para `VAPID_SUBJECT` usa una dirección verificable (`mailto:soporte@tu-dominio.com`). `VAPID_PUBLIC_KEY` es pública, pero debe coincidir exactamente entre Pages y Worker.

### Firebase Hosting (solo tienda estática)

```bash
npm run deploy:firebase
```

Firebase publica la interfaz; la API de pedidos, chats e historial vive en Cloudflare Pages. `scripts/build-firebase.mjs` inyecta `VITE_API_BASE_URL` para que el frontend de Firebase llame a la API de Pages. Si cambias `functions/`, vuelve a ejecutar `npm run deploy`; si agregas migraciones, aplícalas a D1 remoto antes.

## 🔒 Seguridad y privacidad

- **Contraseñas**: mínimo 8 caracteres con mayúscula, número y símbolo; hash PBKDF2-SHA-256 con 100 000 iteraciones (máximo admitido por Web Crypto en Workers).
- **Bloqueo de accesos**: cada 5 intentos fallidos consecutivos, el login se pausa 1, 3, 5 y 10 minutos, y después 1 hora por bloqueo; un inicio correcto reinicia la secuencia (`login_attempts` en D1).
- **Sesiones**: tokens HMAC firmados de 8 horas; cookie HttpOnly más `sessionStorage` con `Authorization: Bearer` (necesario porque la tienda y la API pueden estar en orígenes distintos).
- **Pagos**: simulados por diseño. No se envían ni guardan números completos de tarjeta, vencimientos ni códigos de seguridad; el pedido registra método de pago y estado.
- **Datos personales**: cada envío exige consentimiento explícito y guarda su registro en D1 (`data_consents` / `account_consents`). El asistente solo recibe campos públicos del catálogo; sus llamadas a herramientas se validan en el servidor contra la allowlist del canal y no puede consultar clientes, inventario ni ventas.
- **Anti-alucinación de precios**: si la respuesta del modelo menciona un monto que no coincide exactamente con el catálogo, se reemplaza por un aviso de que el precio lo confirma un asesor.

## 🧪 Verificación y pruebas

```bash
npm run verify                          # consistencia de los datos de la demo
node scripts/test-auth-security.mjs     # hash, bloqueo y política de contraseñas
node scripts/test-assistant-policy.mjs  # allowlist de herramientas del asistente
node scripts/test-chat-reminders.mjs    # cron de recordatorios
node scripts/test-google-sheets.mjs     # integración real con Sheets
```

## 📁 Estructura del proyecto

```
├── functions/
│   ├── [[path]].js            API completa: auth, pedidos, chats, dashboard
│   └── _lib/                  Google Sheets, política de tools, push
├── workers/                   Worker de recordatorios + Web Push (VAPID)
├── migrations/                Esquema y migraciones de D1 (0001–0011)
├── public/service-worker.js   Notificaciones del navegador
├── scripts/                   Build de datos, despliegue y pruebas
├── server/                    Servidor Express local de demostración del bot
├── src/
│   ├── pages/                 Tienda, login, perfil y dashboard de asesores
│   ├── components/            Layout, asistente, analítica, campañas, copiloto y UI compartida
│   ├── lib/                   API, catálogo, cotización, auth, métricas
│   ├── demo/                  CRM de demostración con datos fijos
│   ├── config/empresa.js      Datos corporativos (única fuente)
│   └── data/                  JSON generados desde data/*.csv
├── data/                      CSV de la demo CRM (no alimentan la tienda real)
├── wrangler.jsonc             Cloudflare Pages + D1
├── wrangler.reminders.jsonc   Worker de recordatorios (cron)
└── Como funciona CarSystem.md Mapa técnico del código
```

## 📌 Estado y alcance

- El **flujo de pago es una simulación**: no conecta con una entidad financiera. Los pedidos de prueba se registran y se muestran en el dashboard.
- El catálogo editable proviene **exclusivamente de Google Sheets**; D1 mantiene cuentas, chats, compras y el estado operativo.
- El **CRM de `/demo`** es una demostración con datos fijos (corte 2026-09-30); el dashboard real (`/dashboard-asesores`) opera solo con datos de D1.
- El asistente prepara cotizaciones pero **nunca envía nada por su cuenta**: el consentimiento del formulario queda desmarcado para que la persona lo confirme.

---

<div align="center">

Desarrollado para **CarSystem** · Repuestos automotrices · Guayabal, Medellín

</div>
