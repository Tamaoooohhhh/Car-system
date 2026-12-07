import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')

fs.writeFileSync(
  path.join(root, 'dist', '_routes.json'),
  JSON.stringify({ version: 1, include: ['/api/*', '/asesores', '/dashboard-asesores', '/dashboard-asesores/*', '/demo', '/demo/*'], exclude: [] }, null, 2),
)

console.log('Cloudflare Pages listo: API y rutas protegidas configuradas.')
