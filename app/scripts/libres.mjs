// Arma el catálogo de partituras libres a partir de una copia de https://github.com/OpenScore/Lieder
// Uso: node scripts/libres.mjs <carpeta de la copia>
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join, sep } from 'node:path'

const copia = process.argv[2]
if (!copia) throw new Error('Falta la carpeta con la copia de OpenScore/Lieder.')

/** En la Argentina una obra queda libre 70 años después de la muerte de su autor, contados desde el 1 de enero siguiente. */
const LIBRES_HASTA = 1955

/** Letras que siguen protegidas, o que no se pudo comprobar que ya no lo estén. Revisado con Wikidata el 26 de diciembre de 2026. */
const LETRAS_AFUERA = new Set([
  // Murieron después de 1955.
  'Jean Cocteau', 'Bruce Blunt',
  // No se encontró cuándo murieron, y pudieron llegar a esa fecha.
  'A.S. (unknown)', 'D. Enoch', 'Edwin Simpson-Baikie', 'Eileen Fitzgerald', 'Erich Jansen', 'Ernesto Matoso', 'Florence Hoare', 'Gottfried Hertel', 'Henry Pacory',
  'Herbert P. Thomas', 'Irene Zoepf', 'Jessie Elliot', 'Josephine V. Rowe', 'Louis Guays', 'Ludovic Fortolis', 'Max Alfred Vogel', 'Murdoch Maclean',
  'Oscar Pederneiras Filho', 'R. du Costal', 'Raymond Saint-Léonards', 'Robert Myriel', 'Unknown (M.M.)',
])
/** Llevan una traducción hecha en estos años. */
const TRADUCCIONES_AFUERA = ['Plattdeutsche_Lieder,_Opp.32-34/1_', 'Plattdeutsche_Lieder,_Opp.32-34/3_']

/** Alcanza para estas fichas: un número, y debajo sus datos con dos espacios de sangría. */
function leer(nombre) {
  const fichas = new Map()
  let ficha
  for (const renglon of readFileSync(join(copia, 'data', `${nombre}.yaml`), 'utf8').split('\n')) {
    const [, id] = /^(\S+):\s*$/.exec(renglon) ?? []
    if (id) fichas.set(id, ficha = {})
    const [, clave, valor] = /^ {2}(\w+): (.*)$/.exec(renglon) ?? []
    if (clave) ficha[clave] = valor.trim().replace(/^'(.*)'$/, '$1').replace(/''/g, "'")
  }
  return fichas
}

const VOCES = {
  'Voice': 'voz', 'Women': 'mujeres', 'Men': 'hombres', 'Soprano': 'soprano', 'Sopranos': 'sopranos', 'Alto': 'contralto', 'Contralto': 'contralto',
  'Tenor': 'tenor', 'Tenors': 'tenores', 'Tenore': 'tenor', 'Baritone': 'barítono', 'Bass': 'bajo', 'Basso': 'bajo', 'Mezzo-soprano': 'mezzosoprano',
}
const INSTRUMENTOS = {
  'Piano': 'piano', 'Piano or Harp': 'piano o arpa', 'Guitar': 'guitarra', 'Flute': 'flauta', 'Harpsichord': 'clave', 'Keyboard': 'teclado',
  'Viola': 'viola', 'Violin': 'violín', 'Cello': 'violonchelo', 'Clarinet': 'clarinete', 'Oboe': 'oboe', 'Harp': 'arpa',
}
const EXCEPCIONES = { 'Tenor 1 or Alto': 'tenor 1 o contralto', '2nd Tenor': 'tenor 2' }

/** "Soprano 1, Soprano 2, Piano" → soprano 1, soprano 2 y piano. */
function nombrarVoces(instrumentos = 'Voice, Piano') {
  let cantan = 0
  // Dos pianos figuran como "Piano, Piano".
  const nombres = [...new Set(instrumentos.split(', '))].map((n) => {
    const [, solo, numero = ''] = /^(.*?)( \d)?$/.exec(n)
    if (n in INSTRUMENTOS) return INSTRUMENTOS[n]
    cantan++
    if (n in EXCEPCIONES) return EXCEPCIONES[n]
    if (!(solo in VOCES)) throw new Error(`Falta traducir “${n}”.`)
    return VOCES[solo] + numero
  })
  const ultimo = nombres.pop()
  return { cantan, voces: nombres.length ? `${nombres.join(', ')} y ${ultimo}` : ultimo }
}

function nombrarLetra(letra) {
  if (!letra) return undefined
  if (/^unknown/i.test(letra)) return 'autor desconocido'
  if (/^anonymous/i.test(letra)) return 'anónimo'
  if (/^(traditional|folksong|ballad|volkslieder|old french song|swedish folk poem|portuguese folklore)/i.test(letra)) return 'tradicional'
  return letra
}

// Algunas fichas nombran una carpeta que cambió: vale la que tiene el archivo.
const rutas = new Map(readdirSync(join(copia, 'scores'), { recursive: true }).filter((r) => r.endsWith('.mxl')).map((r) => [basename(r), r.split(sep).join('/')]))
const autores = leer('composers')
const ciclos = leer('sets')
const afuera = []
const canciones = []
for (const [id, c] of leer('scores')) {
  const ciclo = ciclos.get(c.set_id)
  const autor = autores.get(ciclo.composer_id)
  if (!(Number(autor.died) <= LIBRES_HASTA) || LETRAS_AFUERA.has(c.lyricist) || TRADUCCIONES_AFUERA.some((t) => c.path.includes(t))) {
    afuera.push(`${autor.name}: ${c.path.split('/').at(-1)} (${c.lyricist})`)
    continue
  }
  const { cantan, voces } = nombrarVoces(c.instruments)
  if (!cantan) { afuera.push(`${autor.name}: ${c.path.split('/').at(-1)} (no se canta)`); continue }
  const ruta = rutas.get(`lc${id}.mxl`)
  if (!ruta) throw new Error(`Falta el archivo de ${c.path}`)
  const numero = c.number && new RegExp(`^0*${c.number}_`)
  canciones.push({
    titulo: c.name ?? c.path.split('/').at(-1).replace(numero || '', '').replace(/_/g, ' ').replace(/ \)/g, ')').trim(),
    autor: autor.name,
    orden: autor.name_sort,
    ciclo: ciclo.path.endsWith('/_') ? undefined : ciclo.name + (c.number ? `, n.º ${c.number}` : ''),
    letra: nombrarLetra(c.lyricist),
    idiomas: c.language?.toLowerCase().split(' '),
    voces,
    varias: cantan > 1 || undefined,
    ruta,
  })
}

// Por apellido, y cada ciclo en su orden: la 2 antes que la 10.
const { compare } = new Intl.Collator('es', { numeric: true })
canciones.sort((a, b) => compare(a.ruta, b.ruta))

const version = execFileSync('git', ['-C', copia, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const catalogo = { origen: `https://raw.githubusercontent.com/OpenScore/Lieder/${version}/scores/`, canciones }
writeFileSync(new URL('../public/libres.json', import.meta.url), JSON.stringify(catalogo).replace(/\{"titulo"/g, '\n$&') + '\n')
console.log(`${canciones.length} canciones de ${new Set(canciones.map((c) => c.autor)).size} autores. Quedaron afuera ${afuera.length}:\n  ${afuera.join('\n  ')}`)
