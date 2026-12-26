// Arma la web completa: la página de entrada en la raíz y la app en /app. Queda en web/sitio, o en la carpeta que se le pase.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { grabarPortada } from './portada.mjs'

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

// Cada página sale en español en la raíz y en inglés en /en. Si a un idioma le falta un texto, o le sobra, no se arma.
const { ancha, angosta } = await grabarPortada(app)
const textos = Object.fromEntries(['es', 'en'].map((i) => [i, JSON.parse(readFileSync(join(web, 'textos', `${i}.json`), 'utf8'))]))
const usados = new Set()
for (const [idioma, propios] of Object.entries(textos)) {
  const es = idioma === 'es'
  const todos = {
    ...propios, idioma, otro: es ? 'en' : 'es', raiz: es ? '' : '../', otraPagina: es ? 'en/' : '../',
    direccion: `https://mipartitura.vercel.app/${es ? '' : 'en/'}`, partituraAncha: ancha, partituraAngosta: angosta,
  }
  mkdirSync(join(sitio, es ? '.' : 'en'), { recursive: true })
  for (const n of ['index.html', 'licencias.html']) {
    writeFileSync(join(sitio, es ? '.' : 'en', n), readFileSync(join(web, n), 'utf8').replace(/\{\{(\w+)\}\}/g, (_, clave) => {
      if (!(clave in todos)) throw new Error(`Falta "${clave}" en textos/${idioma}.json`)
      usados.add(clave)
      return todos[clave]
    }))
  }
  const sobran = Object.keys(propios).filter((clave) => !usados.has(clave))
  if (sobran.length) throw new Error(`Sobran en textos/${idioma}.json: ${sobran.join(', ')}`)
}

for (const n of ['estilo.css', 'idioma.js', 'portada.js', 'vercel.json']) cpSync(join(web, n), join(sitio, n))
cpSync(join(web, 'imagenes'), join(sitio, 'imagenes'), { recursive: true })
// Como imagen, el dibujo no se entera de que alguien pidió menos movimiento: para ese caso va uno quieto.
const logo = readFileSync(join(raiz, 'marca/logo-animado-claro.svg'), 'utf8')
const quieto = logo.replace('@media (prefers-reduced-motion: reduce)', '@media all')
if (quieto === logo) throw new Error('No se encontró cómo dejar quieto el logo')
writeFileSync(join(sitio, 'imagenes/logo-animado.svg'), logo)
writeFileSync(join(sitio, 'imagenes/logo-quieto.svg'), quieto)
for (const n of ['pdf-anotado', 'tono-y-partes', 'escuchar', 'partichella-lista']) cpSync(join(raiz, 'docs/capturas', `${n}.png`), join(sitio, 'imagenes', `${n}.png`))
for (const peso of [400, 700]) cpSync(join(app, `node_modules/@fontsource/tinos/files/tinos-latin-${peso}-normal.woff2`), join(sitio, `imagenes/tinos-${peso}.woff2`))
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
