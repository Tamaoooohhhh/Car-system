# CarSystem

Sitio de repuestos con solicitudes conectadas a Cloudflare D1, registro e inicio de sesión unificados, compras simuladas persistentes y un dashboard de asesores con bandeja de chats.

## Desarrollo local

```bash
npm install
npx wrangler d1 migrations apply carsystem --local
npm run dev
```

La tienda corre en `http://localhost:5173` y Cloudflare Pages Functions en el puerto `8787`. El acceso está en `/ingresar`; el dashboard protegido está en `/dashboard-asesores`.

Para habilitar login y emitir comprobantes locales, crea `.dev.vars` en la raíz:

```dotenv
ADMIN_PASSWORD=usa-una-clave-segura-de-prueba
AUTH_SESSION_SECRET=una-clave-aleatoria-de-al-menos-32-caracteres
GROQ_API_KEY=tu-clave-de-groq
```

El usuario administrativo predeterminado es `grupo-a-14-`. `ADMIN_PASSWORD` y `AUTH_SESSION_SECRET` solo existen en el servidor; nunca se incluyen en el código público ni en el repositorio. La clave indicada para producción debe configurarse como secreto en Cloudflare.

## Persistencia y datos

`migrations/0001_initial.sql` normaliza personas, consentimientos, vehículos, solicitudes de cotización y solicitudes de registro de talleres. `migrations/0002_accounts_orders_chats.sql` agrega cuentas de cliente, productos y precios autoritativos, pedidos y sus artículos, gastos y categorías, además de conversaciones y mensajes.

El dashboard obtiene ventas, pedidos, gastos y chats exclusivamente desde D1; no usa CSV ni `localStorage`. Los pedidos guardan solo el método de pago y su estado de simulación: no se envían ni guardan números completos de tarjeta, vencimientos o códigos de seguridad. La interfaz permanece en Firebase Hosting y consume la API de Pages con solicitudes `fetch`; las sesiones son tokens firmados de ocho horas guardados en `sessionStorage` y enviados como `Authorization: Bearer`. Las contraseñas de las cuentas de cliente se guardan con PBKDF2-SHA-256 (100.000 iteraciones, el máximo admitido por Web Crypto en Workers).

Los chats de invitados se conservan solo en `sessionStorage` durante la pestaña actual. Las conversaciones de clientes autenticados quedan asociadas a su cuenta en D1 y pueden recuperarse entre sesiones; el asistente usa el nombre del perfil al preparar una solicitud. La bandeja administrativa permite tomar la conversación (desactiva el bot), responder, finalizar y reactivar. Después del cierre, el cliente puede calificar la atención.

Las contraseñas nuevas deben tener al menos 8 caracteres, una mayúscula, un número y un símbolo. Cada cinco intentos fallidos consecutivos, el acceso se bloquea durante intervalos sucesivos de 1, 3, 5 y 10 minutos, y después una hora por bloqueo; un inicio correcto reinicia la secuencia. `migrations/0006_login_attempts.sql` agrega el registro de bloqueos a D1.

### Integración con Google Sheets

La tienda y el chatbot leen el catálogo actual desde la pestaña `productos`, expuesta por `GET /api/catalogo`. Los campos públicos son `sku`, `producto`, `categoria`, `precio_cop`, `marca`, `referencia_fabricante`, `compatibilidad`, `especificacion` y `garantia_meses`; `proveedor` solo se entrega al dashboard. La pestaña Productos del dashboard agrega y edita filas directamente en Sheets. La tienda no utiliza el catálogo compilado como alternativa: si Sheets no está disponible, los productos y el checkout se bloquean hasta poder validar los datos.

Configura `GOOGLE_SHEETS_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL` y `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` en los entornos de Cloudflare Pages; la clave privada debe ser un secreto. En desarrollo local pueden añadirse a `.dev.vars` (si se copia la clave del JSON con `\n` escapados, el backend los convierte a saltos de línea). La tienda y el chatbot fallan explícitamente cuando Sheets no está configurado o no se puede consultar; no presentan datos locales antiguos como actuales.

Al enviar una cotización con consentimiento, la API la guarda en D1 y agrega filas a `clientes` y `cotizaciones`, sin modificar las columnas existentes. Reutiliza el `cliente_id` de una fila con el mismo teléfono; de lo contrario crea una fila de cliente. El correo se conserva en D1 porque `clientes` no tiene una columna de correo. Las solicitudes sin SKU se anotan como `BAJO PEDIDO: ...` en `sku`. D1 mantiene cuentas, chats, compras y el estado operativo; el catálogo editable de productos proviene exclusivamente de Sheets.

### Recordatorios del chat por notificaciones web

En el chat, el cliente puede activar notificaciones y aceptar el permiso nativo del navegador. La suscripción se vincula a la conversación; si continúa abierta y pasan 24 horas desde su último mensaje, un Worker programado envía una notificación web que permite volver al asistente. No se envían mensajes por WhatsApp ni se consultan hojas de cálculo para este recordatorio. El interruptor de la pestaña Recordatorios del dashboard permite pausarlos globalmente.

El chat de invitado también puede registrar la suscripción; no hace falta iniciar sesión. Las notificaciones requieren HTTPS, soporte de Push API, permiso del usuario, una clave VAPID y un Worker (Cloudflare Pages no ejecuta cron). La entrega depende además del servicio Push del navegador y del sistema operativo: el sitio no puede activarlo ni garantizar avisos si ese servicio está deshabilitado, bloqueado o no es compatible. Genera un par de claves VAPID con Node:

```bash
node --input-type=module -e "import { webcrypto } from 'node:crypto'; const pair = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']); const jwk = await webcrypto.subtle.exportKey('jwk', pair.privateKey); const publicKey = Buffer.from([4, ...Buffer.from(jwk.x, 'base64url'), ...Buffer.from(jwk.y, 'base64url')]).toString('base64url'); console.log(JSON.stringify({ VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: jwk.d }, null, 2))"
```

Aplica la migración D1, despliega el Worker, configura sus secretos y luego publica la versión de Pages que contiene el botón de notificaciones:

```bash
npx wrangler d1 migrations apply carsystem --remote
npx wrangler deploy --config wrangler.reminders.jsonc
npx wrangler secret put VAPID_PUBLIC_KEY --config wrangler.reminders.jsonc
npx wrangler secret put VAPID_PRIVATE_KEY --config wrangler.reminders.jsonc
npx wrangler secret put VAPID_SUBJECT --config wrangler.reminders.jsonc
npx wrangler pages secret put VAPID_PUBLIC_KEY --project-name=carsystem-demo
npm run deploy
```

Cuando Wrangler solicite cada secreto, pega la clave correspondiente del resultado generado. Para `VAPID_SUBJECT`, usa una dirección de contacto verificable, por ejemplo `mailto:soporte@tu-dominio.com`. `VAPID_PUBLIC_KEY` es pública, pero debe coincidir exactamente entre Pages y Worker.

`npm run deploy` publica Cloudflare Pages (`carsystem-demo.pages.dev`). Si el sitio público usa Firebase Hosting (`car-system-solution.web.app`), publica también el frontend actualizado con `npm run deploy:firebase`; el despliegue de Pages no actualiza Firebase Hosting.

El asistente público solo recibe los campos públicos del catálogo y no tiene herramientas para leer o modificar hojas. Las llamadas a herramientas se validan en el servidor contra la allowlist del canal; aunque el asistente prepare una cotización, el consentimiento del formulario queda desmarcado para que la persona lo confirme antes de enviar. No se permite consultar clientes, inventario o ventas, ni crear registros fuera del flujo de cotización.

## Construcción y despliegue

```bash
node scripts/test-google-sheets.mjs
node scripts/test-chat-reminders.mjs
npm run verify
npm run build:pages
npm run pages:dev
npm run deploy
```

Para producción, crea la base si aún no existe (`npx wrangler d1 create carsystem`), copia su `database_id` en `wrangler.jsonc` y aplica las migraciones:

```bash
npx wrangler d1 migrations apply carsystem --remote
npx wrangler pages secret put ADMIN_PASSWORD --project-name=carsystem-demo
npx wrangler pages secret put AUTH_SESSION_SECRET --project-name=carsystem-demo
npx wrangler pages secret put GROQ_API_KEY --project-name=carsystem-demo
npm run deploy
```

Los comandos de secretos solicitan el valor de forma interactiva. No uses variables `VITE_*` para credenciales. Para publicar la tienda estática en Firebase Hosting:

```bash
npm run deploy
npm run deploy:firebase
```

Firebase publica solo la tienda estática; la API de pedidos e historial vive en Cloudflare Pages. Cuando cambie `functions/`, ejecuta `npm run deploy` para publicar la API; si agregas migraciones, aplícalas a D1 remoto antes del despliegue. La web pública de Firebase se conecta al backend de Pages configurado por `scripts/build-firebase.mjs`. Después de ingresar o crear una cuenta, el encabezado muestra el nombre y el menú de perfil. Desde `/perfil` se pueden actualizar el nombre, el correo (confirmando la contraseña actual), el teléfono, la contraseña y, para cuentas de taller, el nombre del taller y el municipio. El avatar muestra la inicial; todavía no permite cargar una foto.

## Estructura principal

| Ruta | Contenido |
|---|---|
| `src/pages/` | Tienda, registro e inicio de sesión |
| `src/pages/Perfil.jsx` | Perfil y ajustes de cuenta para clientes |
| `src/pages/DashboardAsesores.jsx` | Dashboard protegido, pedidos, cotizaciones enviadas, gastos y conversaciones |
| `src/components/AssistantWidget.jsx` | Asistente persistente para clientes |
| `functions/[[path]].js` | API de Pages, autenticación, pedidos y chats |
| `migrations/` | Esquema y migraciones de soporte para D1 |
| `data/` | Datos de la demo/analítica; no alimentan la tienda real, que consulta Google Sheets |

El flujo de pago sigue siendo una simulación y no conecta con una entidad financiera. Los pedidos de prueba registrados se muestran en el dashboard.
