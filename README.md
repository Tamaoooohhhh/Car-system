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

El chat público mantiene una copia local para recuperar la conversación después de recargar y sincroniza los mensajes con D1. La bandeja administrativa se actualiza periódicamente y permite tomar la conversación (desactiva el bot), responder, finalizar y reactivar. Después del cierre, el cliente puede calificar la atención.

## Construcción y despliegue

```bash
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
npm run deploy:firebase
```

La web pública de Firebase se conecta al backend de Pages configurado por `scripts/build-firebase.mjs`. Después de ingresar o crear una cuenta, el encabezado muestra el nombre y el menú de perfil. Desde `/perfil` se pueden actualizar el nombre, el correo (confirmando la contraseña actual), el teléfono, la contraseña y, para cuentas de taller, el nombre del taller y el municipio. El avatar muestra la inicial; todavía no permite cargar una foto.

## Estructura principal

| Ruta | Contenido |
|---|---|
| `src/pages/` | Tienda, registro e inicio de sesión |
| `src/pages/Perfil.jsx` | Perfil y ajustes de cuenta para clientes |
| `src/pages/DashboardAsesores.jsx` | Dashboard protegido, pedidos, cotizaciones enviadas, gastos y conversaciones |
| `src/components/AssistantWidget.jsx` | Asistente persistente para clientes |
| `functions/[[path]].js` | API de Pages, autenticación, pedidos y chats |
| `migrations/` | Esquema D1 y datos iniciales de productos |
| `data/` | Datos de referencia para generar el catálogo público; no alimentan el dashboard |

El flujo de pago sigue siendo una simulación y no conecta con una entidad financiera. Los pedidos de prueba registrados se muestran en el dashboard.
