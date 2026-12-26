// Arma la web completa: la página de entrada en la raíz y la app en /app. Queda en web/sitio, o en la carpeta que se le pase.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const web = fileURLToPath(new URL('.', import.meta.url))
const raiz = join(web, '..')
const app = join(raiz, 'app')
const sitio = resolve(process.argv[2] ?? join(web, 'sitio'))
const correr = (...orden) => execFileSync('node', orden, { cwd: app, stdio: 'inherit' })

// Lo que enlaza la carpeta con el proyecto de Vercel no se toca.
mkdirSync(sitio, { recursive: true })
for (const n of readdirSync(sitio)) if (n !== '.vercel') rmSync(join(sitio, n), { recursive: true })

correr('scripts/recursos.mjs')
correr('node_modules/vite/bin/vite.js', 'build', '--mode', 'web', '--base', './', '--outDir', join(sitio, 'app'), '--emptyOutDir')

for (const n of ['index.html', 'licencias.html', 'estilo.css', 'vercel.json']) cpSync(join(web, n), join(sitio, n))
cpSync(join(web, 'imagenes'), join(sitio, 'imagenes'), { recursive: true })
for (const n of ['pdf-anotado', 'tono-y-partes', 'escuchar', 'partichella-lista']) cpSync(join(raiz, 'docs/capturas', `${n}.png`), join(sitio, 'imagenes', `${n}.png`))
cpSync(join(app, 'node_modules/@fontsource/tinos/files/tinos-latin-700-normal.woff2'), join(sitio, 'imagenes/tinos-700.woff2'))
cpSync(join(app, 'public/icono.svg'), join(sitio, 'icono.svg'))
for (const n of ['icono-192.png', 'icono-512.png', 'icono-lleno.png', 'icono-iphone.png']) cpSync(join(web, 'iconos', n), join(sitio, 'app', n))
cpSync(join(web, 'manifest.webmanifest'), join(sitio, 'app/manifest.webmanifest'))

// Las tablas de letras orientales de PDF.js no se guardan: son muchos archivos que casi nadie usa. Con internet, andan igual.
const archivos = readdirSync(join(sitio, 'app'), { recursive: true, withFileTypes: true })
  .filter((a) => a.isFile())
  .map((a) => relative(join(sitio, 'app'), join(a.parentPath, a.name)).split(sep).join('/'))
  .filter((r) => !r.startsWith('pdfjs/cmaps/') && !r.endsWith('.DS_Store'))
  .sort()
const huella = (r) => createHash('sha256').update(readFileSync(join(sitio, 'app', r))).digest('hex').slice(0, 16)
const lista = JSON.stringify(Object.fromEntries(archivos.map((r) => [r, huella(r)])), null, 1)
const guion = readFileSync(join(web, 'sw.js'), 'utf8')
const completo = guion.replace('{/* ruta: huella */}', () => lista)
if (completo === guion) throw new Error('No se encontró dónde va la lista en sw.js')
writeFileSync(join(sitio, 'app/sw.js'), completo)
console.log(`Listo en ${relative(process.cwd(), sitio)}: ${archivos.length} archivos para usar sin internet.`)
