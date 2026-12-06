import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const functionsRoot = path.join(root, 'functions')

const catalog = JSON.parse(fs.readFileSync(path.join(root, 'server', 'catalog.json'), 'utf8'))
fs.writeFileSync(
  path.join(functionsRoot, 'runtime-data.generated.js'),
  `export const catalog = ${JSON.stringify(catalog)}\n`,
)

fs.writeFileSync(
  path.join(root, 'dist', '_routes.json'),
  JSON.stringify({ version: 1, include: ['/api/*', '/asesores', '/dashboard-asesores', '/dashboard-asesores/*', '/demo', '/demo/*'], exclude: [] }, null, 2),
)

console.log('Cloudflare Pages listo: API y rutas protegidas configuradas.')
