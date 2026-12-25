import { versionesDe, type Contenido, type Lista, type MarcaGuardada, type Obra, type Paquete, type Version } from './datos'
import { esRegulador, SIMBOLOS } from './simbolos'
import { crearZip, EXTENSION, INDICE, nombrarCarpeta, sacar } from './zip'

/** Lo que se le manda de una obra a otra persona. Nada de cómo la lee ni la canta quien la manda. */
export interface ObraCompartida {
  id: string
  titulo: string
  autor: string
  archivos: { version: Version; contenido: Contenido; cambiado: number }[]
  marcas: Omit<MarcaGuardada, 'obraId'>[]
  /** Vienen con la partitura digital: qué páginas faltan, cuáles tienen música y qué ya se revisó. */
  salteadas?: number[]
  conMusica?: number[]
  revisados?: string[]
}

export type ListaCompartida = Pick<Lista, 'id' | 'nombre' | 'fecha' | 'obras' | 'cambiada'>
export interface Compartida { obras: ObraCompartida[]; lista?: ListaCompartida }

/** El mismo formato que una copia, con otro tipo: cada uno se abre por su lado. */
interface Indice {
  formato: number
  tipo: 'compartida'
  obras: (Omit<ObraCompartida, 'archivos'> & { archivos: { version: Version; ruta: string; cambiado: number }[] })[]
  lista?: ListaCompartida
}

const FORMATO = 1
const DANADO = 'El archivo está dañado o incompleto. Pedí que te lo manden de nuevo.'
const MAX_INDICE = 40e6
const MAX_ARCHIVO = 100e6
const MAX_OBRAS = 300
const MAX_MARCAS = 50_000

/** Se nombra cada dato que sale. Uno que se agregue mañana a la obra no se manda por descuido. */
function limpiar({ obra: o, marcas }: Paquete, conMarcas: boolean): Omit<ObraCompartida, 'archivos'> {
  return {
    id: o.id, titulo: o.titulo, autor: o.autor, salteadas: o.salteadas, conMusica: o.conMusica, revisados: o.revisados,
    marcas: conMarcas ? marcas.map(({ id, version, herramienta, grosor, tramos, contenido, creada, cambiada }) => ({ id, version, herramienta, grosor, tramos, contenido, creada, cambiada })) : [],
  }
}

interface Pedido {
  obras: string[]
  lista?: Lista
  conMarcas: boolean
  leer: (id: string) => Promise<Paquete>
  escribir: (trozo: Uint8Array) => Promise<void>
  alAvanzar?: (hechas: number, total: number) => void
  corte?: AbortSignal
}

/** Escribe una obra, o las de una lista, en un archivo para quien usa Partitura. */
export async function armarCompartida({ obras, lista, conMarcas, leer, escribir, alAvanzar, corte }: Pedido): Promise<void> {
  const zip = crearZip(escribir)
  const indice: Indice = { formato: FORMATO, tipo: 'compartida', obras: [] }
  const usadas = new Set<string>()
  for (const [i, id] of obras.entries()) {
    corte?.throwIfAborted()
    alAvanzar?.(i, obras.length)
    const paquete = await leer(id)
    const carpeta = nombrarCarpeta(paquete.obra.titulo, usadas)
    const archivos = []
    for (const { version, contenido, cambiado } of paquete.archivos) {
      const ruta = `${carpeta}/${EXTENSION[version]}`
      await zip.sumar(ruta, contenido)
      archivos.push({ version, ruta, cambiado })
    }
    indice.obras.push({ ...limpiar(paquete, conMarcas), archivos })
  }
  if (lista) indice.lista = { id: lista.id, nombre: lista.nombre, fecha: lista.fecha, obras, cambiada: lista.cambiada }
  await zip.sumar(INDICE, JSON.stringify(indice))
  await zip.terminar()
  alAvanzar?.(obras.length, obras.length)
}

/** Lee un archivo compartido y lo comprueba entero. Sin resultado: es otra cosa. */
export function leerCompartida(bytes: Uint8Array): Compartida | undefined {
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return undefined
  let indice: Partial<Indice>
  try {
    const crudo = sacar(bytes, INDICE, MAX_INDICE)
    if (!crudo) return undefined
    indice = JSON.parse(new TextDecoder().decode(crudo)) as Partial<Indice>
  } catch {
    // Cortado por la mitad pierde el índice, pero el primer archivo de adentro dice qué era.
    const primero = new TextDecoder().decode(bytes.subarray(30, 30 + bytes[26]! + 256 * bytes[27]!))
    if (Object.values(EXTENSION).some((e) => primero.endsWith(`/${e}`))) throw new Error(DANADO)
    return undefined
  }
  if (indice?.tipo !== 'compartida') {
    throw new Error('Es una copia de toda la biblioteca. Abrila desde Copias.')
  }
  if (!(Number(indice.formato) <= FORMATO)) throw new Error('Lo mandaron desde una versión más nueva de Partitura. Actualizá la app para abrirlo.')
  try {
    const obras = lista(indice.obras, MAX_OBRAS, (o) => leerObra(o, bytes))
    if (!obras.length || new Set(obras.map((o) => o.id)).size !== obras.length) throw new Error()
    return { obras, lista: indice.lista && leerLista(indice.lista, obras) }
  } catch {
    throw new Error(DANADO)
  }
}

// Lo que llega puede venir de cualquiera: cada dato se comprueba y lo que no se conoce no se guarda.
type Suelto = Record<string, unknown>

function exigir(vale: unknown): asserts vale {
  if (!vale) throw new Error(DANADO)
}

function objeto(v: unknown): Suelto {
  exigir(typeof v === 'object' && v && !Array.isArray(v))
  return v as Suelto
}

function texto(v: unknown, maximo: number): string {
  exigir(typeof v === 'string' && v.length <= maximo)
  return v
}

function identificador(v: unknown): string {
  exigir(typeof v === 'string' && /^[\w-]{1,64}$/.test(v))
  return v
}

function numero(v: unknown, minimo: number, maximo: number): number {
  exigir(typeof v === 'number' && v >= minimo && v <= maximo)
  return v
}

function uno<T extends string>(v: unknown, de: readonly T[]): T {
  exigir(de.includes(v as T))
  return v as T
}

function lista<T>(v: unknown, maximo: number, leer: (x: unknown) => T): T[] {
  exigir(Array.isArray(v) && v.length <= maximo)
  return v.map(leer)
}

const opcional = <T>(v: unknown, leer: (x: unknown) => T): T | undefined => (v === undefined || v === null ? undefined : leer(v))
/** Una fecha del futuro le ganaría para siempre a cualquier cambio propio. */
const momento = (v: unknown) => Math.min(numero(v, 0, Number.MAX_SAFE_INTEGER), Date.now())
const paginas = (v: unknown) => lista(v, 5000, (x) => numero(x, 0, 1e5))

function leerObra(v: unknown, bytes: Uint8Array): ObraCompartida {
  const o = objeto(v)
  const archivos = lista(o.archivos, 2, (x) => {
    const a = objeto(x)
    const version = uno(a.version, ['pdf', 'digital'])
    const contenido = sacar(bytes, texto(a.ruta, 300), MAX_ARCHIVO)
    exigir(contenido?.length)
    return { version, cambiado: momento(a.cambiado), contenido: version === 'digital' ? new TextDecoder().decode(contenido) : contenido.slice().buffer }
  })
  exigir(archivos.length && new Set(archivos.map((a) => a.version)).size === archivos.length)
  return {
    id: identificador(o.id),
    titulo: texto(o.titulo, 1000).trim() || 'Sin título',
    autor: texto(o.autor, 1000),
    archivos,
    marcas: lista(o.marcas, MAX_MARCAS, leerMarca).filter((m) => archivos.some((a) => a.version === m.version)),
    salteadas: opcional(o.salteadas, paginas),
    conMusica: opcional(o.conMusica, paginas),
    revisados: opcional(o.revisados, (r) => lista(r, 5000, identificador)),
  }
}

function leerMarca(v: unknown): ObraCompartida['marcas'][number] {
  const m = objeto(v)
  const herramienta = uno(m.herramienta, ['resaltador', 'lapiz', 'texto', 'simbolo'])
  const contenido = opcional(m.contenido, (c) => texto(c, 5000))
  if (herramienta === 'simbolo') exigir(contenido && (Object.hasOwn(SIMBOLOS, contenido) || esRegulador(contenido)))
  return {
    id: identificador(m.id),
    version: uno(m.version, ['pdf', 'digital']),
    herramienta,
    grosor: numero(m.grosor, 0, 100),
    tramos: lista(m.tramos, 5000, (x) => {
      const t = objeto(x)
      return {
        compas: identificador(t.compas),
        pentagrama: numero(t.pentagrama, 0, 1000),
        puntos: lista(t.puntos, 50_000, (y) => {
          const p = objeto(y)
          return { x: numero(p.x, -1e4, 1e4), y: numero(p.y, -1e4, 1e4) }
        }),
      }
    }),
    contenido,
    creada: momento(m.creada),
    cambiada: momento(m.cambiada),
  }
}

function leerLista(v: unknown, obras: ObraCompartida[]): ListaCompartida {
  const l = objeto(v)
  return {
    id: identificador(l.id),
    nombre: texto(l.nombre, 1000).trim() || 'Lista',
    fecha: opcional(l.fecha, (f) => {
      exigir(typeof f === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f))
      return f
    }),
    obras: lista(l.obras, MAX_OBRAS, identificador).filter((id) => obras.some((o) => o.id === id)),
    cambiada: momento(l.cambiada),
  }
}

/** Qué cambiaría en la biblioteca al agregar una obra compartida. */
export interface Cambio {
  llega: ObraCompartida
  /** La misma obra, si ya está. */
  mia?: Obra
  /** Los archivos que faltan o que llegan más nuevos. */
  versiones: Version[]
  /** Las anotaciones que se suman. */
  marcas: ObraCompartida['marcas']
  /** La partitura digital que llega es otra, y la de acá tiene trabajo propio: hay que elegir. */
  dudosa: boolean
}

export interface LoMio {
  obra: Obra
  /** La huella de la partitura digital que hay ahora. */
  digital?: string
  marcas: MarcaGuardada[]
}

/** Compara lo que llega con lo que hay. Nunca propone perder algo propio sin preguntar. */
export function comparar(llega: ObraCompartida, huellaDigital: string | undefined, mio?: LoMio): Cambio {
  if (!mio) return { llega, versiones: llega.archivos.map((a) => a.version), marcas: llega.marcas, dudosa: false }
  const { obra: mia } = mio
  const versiones = llega.archivos.map((a) => a.version).filter((v) => !mia.archivos[v])
  let dudosa = false
  const digital = llega.archivos.find((a) => a.version === 'digital')
  const base = mia.huellas?.digital
  // Si es la que ya había llegado, no trae nada nuevo aunque después se haya corregido acá.
  if (digital && mia.archivos.digital && huellaDigital !== mio.digital && huellaDigital !== base) {
    const sinTocar = !!base && base === mio.digital
    if (!sinTocar) dudosa = true
    else if (digital.cambiado > mia.archivos.digital) versiones.push('digital')
  }
  const propias = new Map(mio.marcas.map((m) => [m.id, m]))
  const marcas = llega.marcas.filter((m) => {
    const propia = propias.get(m.id)
    if (!propia) return true
    // Si acá se borró o se cambió, vale lo de acá.
    return !propia.borrada && propia.recibida === propia.cambiada && m.cambiada > propia.cambiada
  })
  return { llega, mia, versiones, marcas, dudosa }
}

/** Las anotaciones sobre una partitura digital solo sirven si acá queda esa, o una corregida a partir de esa. */
export function marcasQueSirven({ llega, mia, versiones, marcas, dudosa }: Cambio, reemplazar: boolean): ObraCompartida['marcas'] {
  const misma = !mia || mia.id === llega.id || !!mia.huellas?.digital || versiones.includes('digital') || (dudosa && reemplazar) || !versionesDe(mia).includes('digital')
  return misma ? marcas : marcas.filter((m) => m.version !== 'digital')
}

/** Si ya está todo, no hay nada para agregar. */
export const traeAlgo = (c: Cambio) => !c.mia || !!c.versiones.length || !!c.marcas.length || c.dudosa
