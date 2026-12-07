// Genera fixtures del CRM de demostración; la tienda real consulta Google Sheets.
// Los archivos resultantes no son fuente de datos para el catálogo ni el checkout de producción.
import fs from 'node:fs'
import path from 'node:path'
import Papa from 'papaparse'

const root = path.resolve(import.meta.dirname, '..')
const read = (name) => {
  const text = fs.readFileSync(path.join(root, 'data', `${name}.csv`), 'utf8').replace(/^\uFEFF/, '')
  const { data, errors } = Papa.parse(text, { header: true, skipEmptyLines: true })
  if (errors.length) throw new Error(`${name}.csv: ${errors[0].message}`)
  return data
}

const products = read('productos').map((row) => {
  const product = {}
  for (const [key, value] of Object.entries(row)) {
    const text = (value ?? '').trim()
    if (text === '') product[key] = null
    else if (['precio_cop', 'garantia_meses'].includes(key)) {
      const number = Number(text)
      if (Number.isNaN(number)) throw new Error(`productos.${key}: "${text}" no es número`)
      product[key] = number
    } else product[key] = text
  }
  return product
})

// Vehículos del catálogo: transcripción literal del campo `compatibilidad`
// de productos.csv, estructurada para el buscador por vehículo. No agrega datos.
const VEHICLES = {
  'FR-101': [
    { marca: 'Mazda', linea: 'Mazda 3', desde: 2014, hasta: 2019 },
    { marca: 'Mazda', linea: 'Mazda 2', desde: 2015, hasta: 2020 },
    { marca: 'Mazda', linea: 'CX-30', desde: 2020, hasta: 2022 },
  ],
  'FR-102': [
    { marca: 'Renault', linea: 'Logan', desde: 2013, hasta: 2020 },
    { marca: 'Renault', linea: 'Sandero', desde: 2013, hasta: 2020 },
    { marca: 'Renault', linea: 'Duster', detalle: '4x2', desde: 2012, hasta: 2019 },
  ],
  'MO-201': [
    { marca: 'Chevrolet', linea: 'Spark' },
    { marca: 'Chevrolet', linea: 'Sail' },
    { marca: 'Chevrolet', linea: 'Aveo' },
    { marca: 'Renault', linea: 'Motor 1.4/1.6', detalle: 'rosca 3/4-16 UNF' },
  ],
  'MO-202': [
    { marca: 'Chevrolet', linea: 'Sail', detalle: '1.4', desde: 2011, hasta: 2019 },
    { marca: 'Chevrolet', linea: 'Aveo', detalle: '1.4/1.6', desde: 2008, hasta: 2017 },
  ],
  'SU-301': [
    { marca: 'Renault', linea: 'Sandero', desde: 2012, hasta: 2019 },
    { marca: 'Renault', linea: 'Logan', desde: 2012, hasta: 2019 },
  ],
  'SU-302': [
    { marca: 'Chevrolet', linea: 'Spark GT', desde: 2011, hasta: 2021 },
    { marca: 'Chevrolet', linea: 'Beat', desde: 2011, hasta: 2021 },
  ],
  'EL-401': [], // "Varios modelos": confirmar con asesor
  'EL-402': [{ marca: 'Chevrolet', linea: 'Sail', detalle: '1.4', desde: 2013, hasta: 2019 }],
  'RE-501': [
    { marca: 'Chevrolet', linea: 'Spark GT', detalle: 'transmisión mecánica', desde: 2011, hasta: 2020 },
    { marca: 'Chevrolet', linea: 'Beat', detalle: 'transmisión mecánica', desde: 2011, hasta: 2020 },
  ],
  'RE-502': [{ marca: 'Renault', linea: 'Motor K4M 1.6 16V' }],
  'FI-601': [
    { marca: 'Renault', linea: 'Logan', detalle: '1.6' },
    { marca: 'Renault', linea: 'Sandero', detalle: '1.6' },
    { marca: 'Renault', linea: 'Duster', detalle: '1.6' },
  ],
  'FI-602': [
    { marca: 'Chevrolet', linea: 'Sail' },
    { marca: 'Chevrolet', linea: 'Aveo' },
  ],
}

const missing = products.filter((p) => !(p.sku in VEHICLES)).map((p) => p.sku)
if (missing.length) throw new Error(`Sin entrada de vehículos para: ${missing.join(', ')}`)

const catalog = products.map((p) => ({
  sku: p.sku,
  producto: p.producto,
  descripcion: {
    'FR-101': 'Juego de cuatro pastillas delanteras semimetálicas con sensor acústico de desgaste.',
    'FR-102': 'Disco unitario ventilado de 259 mm; revisa medidas y montaje antes de confirmar la aplicación.',
    'MO-201': 'Filtro de aceite con rosca 3/4-16 y válvula antidrenaje.',
    'MO-202': 'Kit de distribución que incluye correa, tensor y polea guía.',
    'SU-301': 'Amortiguador delantero tipo McPherson a gas; aplica a ambos lados según la ficha.',
    'SU-302': 'Rótula inferior de suspensión suministrada con tuerca.',
    'EL-401': 'Batería libre de mantenimiento de 12 V y 60 Ah; confirma polaridad y borne para tu vehículo.',
    'EL-402': 'Alternador de 12 V y 90 A con polea de seis canales y conector de tres pines.',
    'RE-501': 'Radiador de aluminio y plástico con dos filas para transmisión mecánica.',
    'RE-502': 'Termostato de apertura a 89 °C, incluye empaque.',
    'FI-601': 'Filtro de aire tipo panel de papel de alta retención.',
    'FI-602': 'Filtro de combustible metálico en línea con conexión rápida.',
  }[p.sku],
  categoria: p.categoria,
  marca: p.marca,
  referencia: p.referencia_fabricante,
  compatibilidad: p.compatibilidad,
  especificacion: p.especificacion,
  garantiaMeses: p.garantia_meses,
  vehiculos: VEHICLES[p.sku],
  consultarCompatibilidad: VEHICLES[p.sku].length === 0,
}))

fs.mkdirSync(path.join(root, 'src/data'), { recursive: true })
fs.writeFileSync(path.join(root, 'src/data/catalog.json'), JSON.stringify(catalog, null, 1))
// Compatibilidad con la demo local; el checkout de producción toma precios de Google Sheets.
fs.writeFileSync(path.join(root, 'src/data/precios.json'), JSON.stringify(Object.fromEntries(products.map((p) => [p.sku, p.precio_cop]))))
// El servidor local de demostración lee el mismo catálogo de fixtures.
fs.writeFileSync(path.join(root, 'server/catalog.json'), JSON.stringify(catalog))
console.log(`Catálogo listo: ${products.length} productos.`)
