import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction, type StoreNames } from 'idb'
import type { Tramo } from './anclas'
import type { Cambio, ListaCompartida, LoMio, ObraCompartida } from './compartida'
import { nombreDeBase } from './web'

/** Una obra puede tener el PDF original, la partitura digital, o las dos. */
export type Version = 'pdf' | 'digital'
export type Contenido = ArrayBuffer | string

/** Lo que se cambia y se sincroniza: gana el último cambio. */
export interface Registro {
  cambiada: number
  /** Falta mandarlo a la copia en línea. */
  pendiente?: boolean
  /** Se conserva el aviso, para borrarla también en los otros dispositivos. */
  borrada?: boolean
}

export interface AjusteDeParte { semitonos: number; oculta: boolean }

/** Qué canta quien usa la app en esta obra. */
export interface MiParte {
  id?: string
  /** En cuál de los pentagramas de esa parte, si tiene más de uno. */
  pentagrama?: number
  /** Si en su parte hay dos voces juntas, canta la de abajo. */
  abajo?: boolean
  /** Lee en clave de sol y suena una octava más abajo. */
  octavaAbajo?: boolean
}

export type Cuenta = 'no' | 'primera' | 'todas'

export interface Sonido {
  pulso?: number
  volumen?: Record<string, number>
  /** Volumen del metrónomo, de 0 a 1. */
  metronomo?: number
  /** Los compases que se repiten, del primero al último, contados desde 1. */
  tramo?: [number, number]
  /** Un compás de golpes antes de empezar. Sin elegir, solo al repetir un tramo. */
  cuenta?: Cuenta
}

/** Dónde y cómo quedó abierta una obra. */
export interface Lectura {
  version: Version
  paginaPdf: number
  zoomPdf: number
  /** Recorta el papel vacío alrededor de la música, en el PDF. */
  sinMargenes?: boolean
  /** Primer compás a la vista. La página cambia con el tamaño; el compás, no. */
  compas: string
  tamano: number
  semitonos: number
  /** Partes movidas aparte u ocultas, por su identificador. */
  partes?: Record<string, AjusteDeParte>
  /** Compases que no se quieren ver, contados desde 1: del primero al último de cada tramo, en orden. */
  ocultos?: [number, number][]
  miParte?: MiParte
  /** La nota que se da en el PDF, donde la app no sabe cuál es. Del Do central, 60, al Si de arriba. */
  nota?: number
  /** Si se señalan en la partitura las notas fuera de su registro. */
  conAfuera?: boolean
  /** Cómo se escucha en este dispositivo. */
  sonido?: Sonido
}

export interface Obra extends Registro {
  id: string
  titulo: string
  autor: string
  /** Qué versiones tiene y cuándo cambió el contenido de cada una. */
  archivos: Partial<Record<Version, number>>
  creada: number
  abierta: number
  lectura: Lectura
  /** Páginas del PDF que no se pudieron leer. Solo está si la partitura digital salió de una conversión. */
  salteadas?: number[]
  /** Páginas del PDF que tienen música, en orden. Sirve para encontrar cada renglón en el original. */
  conMusica?: number[]
  /** Compases dudosos que el cantante ya dio por buenos. */
  revisados?: string[]
  /** La huella de cada archivo tal como se agregó, para reconocerlo si llega de nuevo. Una conversión no la tiene. */
  huellas?: Partial<Record<Version, string>>
}

/** Lo de la lectura que es de la obra y viaja con ella. Por dónde iba y cómo suena queda en cada dispositivo. */
export const compartido = ({ semitonos, partes, ocultos, miParte, nota }: Lectura) => ({ semitonos, partes, ocultos, miParte, nota })

export const versionesDe = (o: Obra) => (['pdf', 'digital'] as const).filter((v) => o.archivos[v])

/** Una página ya convertida, mientras faltan las demás. Permite seguir si se corta. */
export interface PaginaConvertida {
  obraId: string
  pagina: number
  musicxml?: string
  /** Por qué no se pudo convertir. */
  motivo?: string
}

export interface Marca {
  id: string
  obraId: string
  version: Version
  herramienta: 'resaltador' | 'lapiz' | 'texto' | 'simbolo'
  /** Grosor del trazo, o alto del texto o símbolo, relativo al alto de la caja a la que está anclada. */
  grosor: number
  /** Un texto o símbolo tiene un solo tramo, con el punto donde va. */
  tramos: Tramo[]
  /** El texto escrito, o qué símbolo es. */
  contenido?: string
  creada: number
}

/** `recibida`: la mandó otra persona, y cómo estaba. Si `cambiada` es otra, se tocó acá. */
export type MarcaGuardada = Marca & Registro & { recibida?: number }

/** Obras en el orden en que se cantan, para un ensayo o un concierto. */
export interface Lista extends Registro {
  id: string
  nombre: string
  /** El día, como 2027-04-18. */
  fecha?: string
  /** La mandó otra persona, y cómo estaba. Si `cambiada` es otra, se tocó acá. */
  recibida?: number
  /** Puede nombrar una obra eliminada, que no se muestra, o una que todavía no llegó desde otro dispositivo. */
  obras: string[]
  creada: number
}

export interface Archivo {
  obraId: string
  version: Version
  contenido: Contenido
  cambiado: number
  /** De cuándo es el contenido que ya está en la copia en línea. */
  subido?: number
}

/** Lo que se cantó sobre una obra. Queda solo en este dispositivo. El sonido se guarda aparte, en trozos. */
export interface Grabacion {
  id: string
  obraId: string
  creada: number
  /** En segundos. Crece a medida que se graba. */
  duracion: number
  formato: 'aac' | 'pcm'
  /** Muestras por segundo. */
  muestreo: number
  /** Cuántas muestras de silencio agrega el formato al principio. */
  relleno: number
  /** Lo más fuerte que se cantó, de 0 a 1. */
  pico: number
  /** Segundos grabados antes de que empezara a sonar la música. */
  antes: number
  /** Cuánto más tarde llega la voz que la música, en segundos: lo medido en el dispositivo y lo que se corrió a mano. */
  atraso: number
  ajuste: number
  /** Por dónde sonaba la música. Sin auriculares, el micrófono también la oyó. */
  porDonde?: 'parlante' | 'cable' | 'bluetooth'
  /** Con qué se cantó. Falta si fue sin acompañamiento. */
  musica?: Pick<Lectura, 'semitonos' | 'partes' | 'ocultos'> & {
    /** Desde qué segundo de la obra, a la velocidad escrita. */
    desde: number
    /** Hasta dónde sonaba, si se repetía un tramo. */
    hasta?: number
    compas: string
    /** 1 es la velocidad escrita. */
    velocidad: number
    pulso: number
    volumen?: Record<string, number>
  }
}

/** Una obra con todo lo suyo. */
export interface Paquete { obra: Obra; archivos: Archivo[]; marcas: MarcaGuardada[] }

interface Esquema extends DBSchema {
  obras: { key: string; value: Obra }
  archivos: { key: [string, Version]; value: Archivo }
  marcas: { key: string; value: MarcaGuardada; indexes: { porObra: string } }
  paginas: { key: [string, number]; value: PaginaConvertida }
  listas: { key: string; value: Lista }
  grabaciones: { key: string; value: Grabacion; indexes: { porObra: string } }
  trozos: { key: [string, number]; value: { grabacion: string; n: number; datos: Uint8Array<ArrayBuffer> } }
}

/** En un teléfono, con el tamaño de la tablet entraría un compás por renglón. */
export const tamanoInicial = () => (globalThis.innerWidth < 480 ? 30 : 45)

let conexion: Promise<IDBPDatabase<Esquema>> | undefined

function base() {
  return (conexion ??= openDB<Esquema>(nombreDeBase(), 5, {
    async upgrade(db, anterior, _nueva, t) {
      if (anterior < 1) {
        db.createObjectStore('obras', { keyPath: 'id' })
        db.createObjectStore('archivos', { keyPath: ['obraId', 'version'] })
        db.createObjectStore('marcas', { keyPath: 'id' }).createIndex('porObra', 'obraId')
      }
      if (anterior < 2) db.createObjectStore('paginas', { keyPath: ['obraId', 'pagina'] })
      if (anterior && anterior < 3) await fecharCambios(t)
      if (anterior < 4) db.createObjectStore('listas', { keyPath: 'id' })
      if (anterior < 5) {
        db.createObjectStore('grabaciones', { keyPath: 'id' }).createIndex('porObra', 'obraId')
        db.createObjectStore('trozos', { keyPath: ['grabacion', 'n'] })
      }
    },
  }))
}

/** Desde la versión 3, cada dato sabe cuándo cambió. */
async function fecharCambios(t: IDBPTransaction<Esquema, StoreNames<Esquema>[], 'versionchange'>) {
  type Anterior = Obra & { versiones?: Version[]; modificada?: number }
  for await (const c of t.objectStore('obras')) {
    const { versiones = [], modificada = c.value.creada, ...obra } = c.value as Anterior
    await c.update({ ...obra, archivos: Object.fromEntries(versiones.map((v) => [v, modificada])), cambiada: modificada, pendiente: true })
  }
  for await (const c of t.objectStore('archivos')) await c.update({ ...c.value, cambiado: (await t.objectStore('obras').get(c.value.obraId))?.cambiada ?? 1 })
  for await (const c of t.objectStore('marcas')) await c.update({ ...c.value, cambiada: c.value.creada, pendiente: true })
}

export async function listarObras(): Promise<Obra[]> {
  const obras = await (await base()).getAll('obras')
  return obras.filter((o) => !o.borrada).sort((a, b) => b.abierta - a.abierta)
}

export async function leerObra(id: string): Promise<Obra | undefined> {
  const obra = await (await base()).get('obras', id)
  return obra?.borrada ? undefined : obra
}

/** Dos archivos iguales tienen la misma huella (SHA-256). */
export async function huellaDe(contenido: Contenido): Promise<string> {
  const bytes = typeof contenido === 'string' ? new TextEncoder().encode(contenido) : new Uint8Array(contenido)
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** La obra que ya tiene ese mismo archivo, si hay. */
export async function buscarIgual(version: Version, contenido: Contenido): Promise<Obra | undefined> {
  const huella = await huellaDe(contenido)
  for (const o of await listarObras()) if ((await huellaGuardada(o, version)) === huella) return o
}

/**
 * Las obras de antes no la tienen: se calcula la primera vez. No es un cambio de la persona, así que no se manda.
 * La de una digital no se guarda: puede ser una conversión o una corrección de acá, y no como llegó.
 */
async function huellaGuardada(o: Obra, version: Version): Promise<string | undefined> {
  if (o.huellas?.[version] || !o.archivos[version]) return o.huellas?.[version]
  const archivo = await (await base()).get('archivos', [o.id, version])
  if (!archivo) return undefined
  const huella = await huellaDe(archivo.contenido)
  if (version === 'pdf') await cambiar(o.id, (actual) => ({ ...actual, huellas: { ...actual.huellas, [version]: huella } }))
  return huella
}

export async function crearObra(datos: { titulo: string; autor: string; version: Version; contenido: Contenido }): Promise<Obra> {
  const huella = await huellaDe(datos.contenido)
  const ahora = Date.now()
  const obra: Obra = {
    id: crypto.randomUUID(),
    titulo: datos.titulo,
    autor: datos.autor,
    archivos: { [datos.version]: ahora },
    huellas: { [datos.version]: huella },
    creada: ahora,
    abierta: ahora,
    cambiada: ahora,
    pendiente: true,
    lectura: { version: datos.version, paginaPdf: 1, zoomPdf: 1, compas: '', tamano: tamanoInicial(), semitonos: 0 },
  }
  const t = (await base()).transaction(['obras', 'archivos'], 'readwrite')
  await Promise.all([
    t.objectStore('obras').add(obra),
    t.objectStore('archivos').add({ obraId: obra.id, version: datos.version, contenido: datos.contenido, cambiado: ahora }),
    t.done,
  ])
  return obra
}

/** Suma a una obra la versión que le falta. No reemplaza: las marcas dependen del contenido. */
export async function agregarVersion(id: string, version: Version, contenido: Contenido): Promise<void> {
  const huella = await huellaDe(contenido)
  await sumarVersion(id, version, contenido, (o) => ({ ...o, huellas: { ...o.huellas, [version]: huella }, lectura: { ...o.lectura, version } }))
}

/** Guarda el resultado de la conversión. No cambia la versión a la vista: puede haber alguien leyendo el PDF. */
export async function guardarConversion(id: string, musicxml: string, salteadas: number[], conMusica: number[]): Promise<void> {
  await sumarVersion(id, 'digital', musicxml, (o) => ({ ...o, salteadas, conMusica }))
}

async function sumarVersion(id: string, version: Version, contenido: Contenido, cambio: (o: Obra) => Obra): Promise<void> {
  await escribirArchivo(id, version, contenido, (o) => {
    if (o.archivos[version]) throw new Error('La obra ya tiene esa versión.')
    return cambio(o)
  })
}

/** Guarda la partitura digital corregida. */
export const guardarCorreccion = (id: string, musicxml: string) => escribirArchivo(id, 'digital', musicxml, (o) => o)

async function escribirArchivo(id: string, version: Version, contenido: Contenido, cambio: (o: Obra) => Obra): Promise<void> {
  const t = (await base()).transaction(['obras', 'archivos', 'paginas'], 'readwrite')
  const obras = t.objectStore('obras')
  const obra = await obras.get(id)
  if (!obra || obra.borrada) throw new Error('La obra ya no existe.')
  const ahora = Date.now()
  const nueva = { ...cambio(obra), archivos: { ...obra.archivos, [version]: ahora }, cambiada: ahora, pendiente: true }
  await Promise.all([
    obras.put(nueva),
    t.objectStore('archivos').put({ obraId: id, version, contenido, cambiado: ahora }),
    t.objectStore('paginas').delete(paginasDe(id)),
    t.done,
  ])
}

const archivosDe = (id: string) => IDBKeyRange.bound([id, ''], [id, '\uffff'])
const trozosDe = (id: string) => IDBKeyRange.bound([id, 0], [id, Infinity])
const paginasDe = (id: string) => IDBKeyRange.bound([id, 0], [id, Infinity])

export async function leerPaginas(id: string): Promise<PaginaConvertida[]> {
  return (await base()).getAll('paginas', paginasDe(id))
}

export async function guardarPagina(pagina: PaginaConvertida): Promise<void> {
  await (await base()).put('paginas', pagina)
}

export async function olvidarPaginas(id: string): Promise<void> {
  await (await base()).delete('paginas', paginasDe(id))
}

async function cambiar(id: string, cambio: (o: Obra) => Obra): Promise<void> {
  const t = (await base()).transaction('obras', 'readwrite')
  const obra = await t.store.get(id)
  if (obra && !obra.borrada) await t.store.put(cambio(obra))
  await t.done
}

const cambiada = () => ({ cambiada: Date.now(), pendiente: true })

export const editarObra = (id: string, datos: Partial<Pick<Obra, 'titulo' | 'autor' | 'revisados'>>) =>
  cambiar(id, (o) => ({ ...o, ...datos, ...cambiada() }))

export const guardarLectura = (id: string, lectura: Lectura) =>
  cambiar(id, (o) => {
    const igual = JSON.stringify(compartido(o.lectura)) === JSON.stringify(compartido(lectura))
    return { ...o, lectura, abierta: Date.now(), ...(igual ? {} : cambiada()) }
  })

export async function eliminarObra(id: string): Promise<void> {
  const t = (await base()).transaction(TODO_LO_SUYO, 'readwrite')
  const obra = await t.objectStore('obras').get(id)
  if (obra) await vaciar(t, { ...obra, titulo: '', autor: '', archivos: {}, borrada: true, ...cambiada() })
  await t.done
}

const TODO_LO_SUYO = ['obras' as const, 'archivos' as const, 'marcas' as const, 'paginas' as const, 'grabaciones' as const, 'trozos' as const]
type Escritura = IDBPTransaction<Esquema, typeof TODO_LO_SUYO, 'readwrite'>

/** Borra todo lo de una obra y deja solo el aviso de que se borró. */
async function vaciar(t: Escritura, aviso: Obra): Promise<void> {
  const marcas = t.objectStore('marcas')
  const ids = await marcas.index('porObra').getAllKeys(aviso.id)
  const grabaciones = await t.objectStore('grabaciones').index('porObra').getAllKeys(aviso.id)
  await Promise.all([
    t.objectStore('obras').put(aviso),
    t.objectStore('archivos').delete(archivosDe(aviso.id)),
    ...ids.map((m) => marcas.delete(m)),
    ...grabaciones.flatMap((g) => [t.objectStore('grabaciones').delete(g), t.objectStore('trozos').delete(trozosDe(g))]),
    t.objectStore('paginas').delete(paginasDe(aviso.id)),
  ])
}

export async function leerArchivo(obraId: string, version: Version): Promise<Contenido> {
  const archivo = await (await base()).get('archivos', [obraId, version])
  if (!archivo) throw new Error('No se encontró el archivo de esta obra.')
  return archivo.contenido
}

export async function leerMarcas(obraId: string): Promise<Marca[]> {
  const marcas = await (await base()).getAllFromIndex('marcas', 'porObra', obraId)
  return marcas.filter((m) => !m.borrada).sort((a, b) => a.creada - b.creada)
}

export async function guardarMarca(marca: Marca): Promise<void> {
  await (await base()).put('marcas', { ...marca, ...cambiada() })
}

export async function borrarMarca(marca: Marca): Promise<void> {
  await (await base()).put('marcas', { ...marca, tramos: [], contenido: undefined, borrada: true, ...cambiada() })
}

// ---------------------------------------------------------------- grabaciones

/** De la más nueva a la más vieja. */
export async function listarGrabaciones(obraId: string): Promise<Grabacion[]> {
  return (await (await base()).getAllFromIndex('grabaciones', 'porObra', obraId)).sort((a, b) => b.creada - a.creada)
}

/** Guarda un trozo junto con lo que dura todo hasta ahí: si se corta, lo anterior queda entero. */
export async function guardarTrozo(g: Grabacion, n: number, datos: Uint8Array<ArrayBuffer>): Promise<void> {
  const t = (await base()).transaction(['grabaciones', 'trozos'], 'readwrite')
  await Promise.all([t.objectStore('grabaciones').put(g), t.objectStore('trozos').put({ grabacion: g.id, n, datos }), t.done])
}

export async function leerTrozo(id: string, n: number): Promise<Uint8Array<ArrayBuffer> | undefined> {
  return (await (await base()).get('trozos', [id, n]))?.datos
}

export async function guardarGrabacion(g: Grabacion): Promise<void> {
  await (await base()).put('grabaciones', g)
}

export async function borrarGrabacion(id: string): Promise<void> {
  const t = (await base()).transaction(['grabaciones', 'trozos'], 'readwrite')
  await Promise.all([t.objectStore('grabaciones').delete(id), t.objectStore('trozos').delete(trozosDe(id)), t.done])
}

// ---------------------------------------------------------------- listas

export async function crearLista(nombre: string, fecha?: string): Promise<Lista> {
  const ahora = Date.now()
  const lista: Lista = { id: crypto.randomUUID(), nombre, fecha, obras: [], creada: ahora, cambiada: ahora, pendiente: true }
  await (await base()).add('listas', lista)
  return lista
}

/** Primero lo que viene, después lo que no tiene fecha y al final lo que ya pasó. */
export function ordenarListas(listas: Lista[], hoy: string): Lista[] {
  const grupo = ({ fecha }: Lista) => (!fecha ? 1 : fecha >= hoy ? 0 : 2)
  return listas.toSorted((a, b) => grupo(a) - grupo(b)
    || (grupo(a) === 0 ? a.fecha!.localeCompare(b.fecha!) : (b.fecha ?? '').localeCompare(a.fecha ?? ''))
    || b.creada - a.creada)
}

/** Hoy, en la hora de la tablet. */
export function hoy(): string {
  const d = new Date()
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
}

export async function listarListas(): Promise<Lista[]> {
  return ordenarListas((await (await base()).getAll('listas')).filter((l) => !l.borrada), hoy())
}

/** Una lista con sus obras. En lugar de una que todavía no llegó, está solo su identificador. */
export async function leerLista(id: string): Promise<{ lista: Lista; obras: (Obra | string)[] } | undefined> {
  const t = (await base()).transaction(['listas', 'obras'])
  const lista = await t.objectStore('listas').get(id)
  if (!lista || lista.borrada) return undefined
  const obras = await Promise.all(lista.obras.map(async (o) => (await t.objectStore('obras').get(o)) ?? o))
  return { lista, obras: obras.filter((o) => typeof o === 'string' || !o.borrada) }
}

export async function editarLista(id: string, cambio: (l: Lista) => Partial<Pick<Lista, 'nombre' | 'fecha' | 'obras'>>): Promise<void> {
  const t = (await base()).transaction('listas', 'readwrite')
  const lista = await t.store.get(id)
  if (lista && !lista.borrada) await t.store.put({ ...lista, ...cambio(lista), ...cambiada() })
  await t.done
}

/** Las obras quedan en la biblioteca. */
export async function eliminarLista(id: string): Promise<void> {
  const t = (await base()).transaction('listas', 'readwrite')
  const lista = await t.store.get(id)
  if (lista) await t.store.put({ ...lista, nombre: '', fecha: undefined, obras: [], borrada: true, ...cambiada() })
  await t.done
}

/** Recupera una lista de una copia. Si acá cambió después, queda como está. */
export async function recuperarLista(otra: Lista): Promise<boolean> {
  const t = (await base()).transaction('listas', 'readwrite')
  const mia = await t.store.get(otra.id)
  const vuelve = !mia || !!mia.borrada
  if (vuelve || otra.cambiada > mia.cambiada) await t.store.put({ ...otra, pendiente: true, ...(mia?.borrada ? cambiada() : {}) })
  await t.done
  return vuelve
}

// ---------------------------------------------------------------- copias

export async function leerPaquete(id: string): Promise<Paquete> {
  const t = (await base()).transaction(['obras', 'archivos', 'marcas'])
  const [obra, archivos, marcas] = await Promise.all([
    t.objectStore('obras').get(id),
    t.objectStore('archivos').getAll(archivosDe(id)),
    t.objectStore('marcas').index('porObra').getAll(id),
  ])
  if (!obra) throw new Error('La obra ya no existe.')
  return { obra, archivos, marcas: marcas.filter((m) => !m.borrada) }
}

/**
 * Junta dos estados de la misma obra: gana el último cambio, y de cada archivo, el más nuevo.
 * Si el resultado no es igual a ninguno de los dos, cuenta como un cambio nuevo.
 */
export function juntarObras(mia: Obra, otra: Obra): Obra {
  const gana = otra.cambiada > mia.cambiada ? otra : mia
  if (gana.borrada) return gana
  const pierde = gana === mia ? otra : mia
  const archivos = { ...gana.archivos }
  for (const v of versionesDe(pierde)) archivos[v] = Math.max(archivos[v] ?? 0, pierde.archivos[v]!)
  const suma = versionesDe(pierde).some((v) => archivos[v] !== gana.archivos[v])
  const digital = archivos.digital === gana.archivos.digital ? gana : pierde
  return {
    ...gana,
    archivos,
    huellas: { ...pierde.huellas, ...gana.huellas },
    salteadas: digital.salteadas,
    conMusica: digital.conMusica,
    abierta: mia.abierta,
    // Por dónde iba es de este dispositivo; el tono y lo que se ve, de la obra.
    lectura: { ...mia.lectura, ...compartido(gana.lectura) },
    ...(suma ? { cambiada: gana.cambiada + (gana === mia ? 0 : 1), pendiente: true } : {}),
  }
}

/**
 * Recupera una obra de una copia de seguridad. Trae lo que falta y no pisa lo que cambió después.
 * Una obra eliminada vuelve: para eso se la recupera.
 */
export async function recuperar(p: Paquete): Promise<{ obra: boolean; marcas: number }> {
  const t = (await base()).transaction(['obras', 'archivos', 'marcas'], 'readwrite')
  const [obras, archivos, marcas] = [t.objectStore('obras'), t.objectStore('archivos'), t.objectStore('marcas')]
  const mia = await obras.get(p.obra.id)
  const vuelve = !mia || !!mia.borrada
  const otra: Obra = { ...p.obra, borrada: undefined, pendiente: true, ...(mia?.borrada ? cambiada() : {}) }
  const nueva = vuelve ? otra : juntarObras(mia, otra)
  if (vuelve || nueva.cambiada !== mia.cambiada || versionesDe(nueva).some((v) => nueva.archivos[v] !== mia.archivos[v])) {
    await obras.put({ ...nueva, pendiente: true })
  }
  for (const a of p.archivos) {
    const mio = await archivos.get([a.obraId, a.version])
    if (!mio || a.cambiado > mio.cambiado) await archivos.put({ ...a, subido: undefined })
  }
  let sumadas = 0
  for (const m of p.marcas) {
    const mia = await marcas.get(m.id)
    if (mia && m.cambiada <= mia.cambiada) continue
    await marcas.put({ ...m, pendiente: true })
    sumadas++
  }
  await t.done
  return { obra: vuelve, marcas: sumadas }
}

// ---------------------------------------------------------------- lo que manda otra persona

/** Lo que ya hay de una obra que llega: la misma, o una con el mismo archivo. */
export async function leerMia({ id, archivos }: ObraCompartida): Promise<LoMio | undefined> {
  let obra = await leerObra(id)
  for (const a of archivos) obra ??= await buscarIgual(a.version, a.contenido)
  if (!obra) return undefined
  const db = await base()
  const [digital, marcas] = await Promise.all([db.get('archivos', [obra.id, 'digital']), db.getAllFromIndex('marcas', 'porObra', obra.id)])
  return { obra, digital: digital && (await huellaDe(digital.contenido)), marcas }
}

/** Suma una obra compartida a la biblioteca. El tono, lo que se ve y “Mi parte” quedan como estaban. */
export async function sumarCompartida({ llega, mia, versiones, dudosa }: Cambio, llegan: ObraCompartida['marcas'], reemplazar: boolean): Promise<string> {
  const id = mia?.id ?? llega.id
  const trae = new Set(dudosa && reemplazar ? [...versiones, 'digital' as const] : versiones)
  const archivos = llega.archivos.filter((a) => trae.has(a.version))
  const huellas = Object.fromEntries(await Promise.all(archivos.map(async (a) => [a.version, await huellaDe(a.contenido)])))
  const ahora = Date.now()
  const t = (await base()).transaction(['obras', 'archivos', 'marcas', 'paginas'], 'readwrite')
  const previa = await t.objectStore('obras').get(id)
  const actual: Obra = previa && !previa.borrada ? previa : {
    id, titulo: llega.titulo, autor: llega.autor, archivos: {}, creada: ahora, abierta: ahora, ...cambiada(),
    lectura: { version: verPrimero(llega, llegan), paginaPdf: 1, zoomPdf: 1, compas: '', tamano: tamanoInicial(), semitonos: 0 },
  }
  // Tiene que ser más nuevo que el que reemplaza: así llega también a los otros dispositivos.
  const fechas = Object.fromEntries(archivos.map((a) => [a.version, Math.max(a.cambiado, (actual.archivos[a.version] ?? 0) + 1)]))
  const { salteadas, conMusica, revisados } = trae.has('digital') ? llega : actual
  await t.objectStore('obras').put({ ...actual, archivos: { ...actual.archivos, ...fechas }, huellas: { ...actual.huellas, ...huellas }, salteadas, conMusica, revisados, ...cambiada() })
  for (const { version, contenido } of archivos) await t.objectStore('archivos').put({ obraId: id, version, contenido, cambiado: fechas[version]! })
  if (trae.has('digital')) await t.objectStore('paginas').delete(paginasDe(id))
  for (const m of llegan) {
    const propia = await t.objectStore('marcas').get(m.id)
    if (!propia || propia.obraId === id) await t.objectStore('marcas').put({ ...m, obraId: id, recibida: m.cambiada, pendiente: true })
  }
  await t.done
  return id
}

/** La digital, salvo que las anotaciones estén en el PDF. */
const verPrimero = ({ archivos }: ObraCompartida, marcas: ObraCompartida['marcas']): Version =>
  archivos.length === 1 ? archivos[0]!.version : marcas.length && marcas.every((m) => m.version === 'pdf') ? 'pdf' : 'digital'

/** Suma una lista compartida. `obras` ya son las de esta biblioteca. Si acá se cambió, solo agrega las que faltan. */
export async function sumarLista({ id, nombre, fecha, cambiada: enviada }: ListaCompartida, obras: string[]): Promise<void> {
  const t = (await base()).transaction('listas', 'readwrite')
  const mia = await t.store.get(id)
  if (!mia || mia.borrada) await t.store.put({ id, nombre, fecha, obras, creada: Date.now(), ...cambiada(), recibida: enviada })
  else if (mia.recibida === mia.cambiada && enviada > mia.cambiada) await t.store.put({ ...mia, nombre, fecha, obras, cambiada: enviada, recibida: enviada, pendiente: true })
  else {
    const faltan = obras.filter((o) => !mia.obras.includes(o))
    if (faltan.length) await t.store.put({ ...mia, obras: [...mia.obras, ...faltan], ...cambiada() })
  }
  await t.done
}

// ---------------------------------------------------------------- sincronización

export async function leerPendientes(): Promise<{ obras: Obra[]; marcas: MarcaGuardada[]; listas: Lista[] }> {
  const t = (await base()).transaction(['obras', 'marcas', 'listas'])
  const [obras, marcas, listas] = await Promise.all([t.objectStore('obras').getAll(), t.objectStore('marcas').getAll(), t.objectStore('listas').getAll()])
  return { obras: obras.filter((o) => o.pendiente), marcas: marcas.filter((m) => m.pendiente), listas: listas.filter((l) => l.pendiente) }
}

/** Al empezar con una cuenta no se sabe qué tiene: se ofrece todo. */
export async function marcarTodoPendiente(): Promise<void> {
  const t = (await base()).transaction(['obras', 'archivos', 'marcas', 'listas'], 'readwrite')
  for await (const c of t.objectStore('listas')) await c.update({ ...c.value, pendiente: true })
  for await (const c of t.objectStore('obras')) await c.update({ ...c.value, pendiente: true })
  for await (const c of t.objectStore('marcas')) await c.update({ ...c.value, pendiente: true })
  for await (const c of t.objectStore('archivos')) await c.update({ ...c.value, subido: undefined })
  await t.done
}

export async function archivosPorSubir(id: string): Promise<Archivo[]> {
  return (await (await base()).getAll('archivos', archivosDe(id))).filter((a) => a.subido !== a.cambiado)
}

/** De cuándo es cada archivo que hay en este dispositivo. */
export async function fechasDeArchivos(id: string): Promise<Partial<Record<Version, number>>> {
  const archivos = await (await base()).getAll('archivos', archivosDe(id))
  return Object.fromEntries(archivos.map((a) => [a.version, a.cambiado]))
}

export async function marcarSubido({ obraId, version, cambiado }: Pick<Archivo, 'obraId' | 'version' | 'cambiado'>): Promise<void> {
  const t = (await base()).transaction('archivos', 'readwrite')
  const archivo = await t.store.get([obraId, version])
  if (archivo) await t.store.put({ ...archivo, subido: cambiado })
  await t.done
}

/** Ya están en la copia en línea, salvo lo que cambió mientras se mandaba. */
export async function confirmarEnvio(obras: Obra[], marcas: MarcaGuardada[], listas: Lista[]): Promise<void> {
  const t = (await base()).transaction(['obras', 'marcas', 'listas'], 'readwrite')
  for (const o of obras) {
    const mia = await t.objectStore('obras').get(o.id)
    if (mia?.cambiada === o.cambiada) await t.objectStore('obras').put({ ...mia, pendiente: false })
  }
  for (const m of marcas) {
    const mia = await t.objectStore('marcas').get(m.id)
    if (mia?.cambiada === m.cambiada) await t.objectStore('marcas').put({ ...mia, pendiente: false })
  }
  for (const l of listas) {
    const mia = await t.objectStore('listas').get(l.id)
    if (mia?.cambiada === l.cambiada) await t.objectStore('listas').put({ ...mia, pendiente: false })
  }
  await t.done
}

/** Junta una obra que llegó de otro dispositivo, con los archivos que acá faltaban o eran más viejos. */
export async function recibirObra(otra: Obra, nuevos: Archivo[]): Promise<void> {
  const t = (await base()).transaction(TODO_LO_SUYO, 'readwrite')
  const [obras, archivos, marcas] = [t.objectStore('obras'), t.objectStore('archivos'), t.objectStore('marcas')]
  const mia = await obras.get(otra.id)
  const junta = mia ? juntarObras(mia, otra) : otra
  if (junta.borrada) {
    if (junta === otra) await vaciar(t, { ...otra, archivos: {}, pendiente: false })
    return t.done
  }
  await obras.put({ ...junta, pendiente: junta.cambiada !== otra.cambiada || !mismosArchivos(junta, otra) })
  for (const a of nuevos) {
    const mio = await archivos.get([a.obraId, a.version])
    if (!mio || a.cambiado > mio.cambiado) await archivos.put(a)
  }
  // Si del otro lado se eliminó pero acá cambió después, vuelve: hay que mandar todo de nuevo.
  for (const a of await archivos.getAll(archivosDe(otra.id))) {
    await archivos.put({ ...a, subido: otra.archivos[a.version] === a.cambiado ? a.cambiado : undefined })
  }
  if (otra.borrada) for (const m of await marcas.index('porObra').getAll(otra.id)) await marcas.put({ ...m, pendiente: true })
  return t.done
}

const mismosArchivos = (a: Obra, b: Obra) => (['pdf', 'digital'] as const).every((v) => a.archivos[v] === b.archivos[v])

export async function recibirMarcas(otras: MarcaGuardada[]): Promise<void> {
  const t = (await base()).transaction(['obras', 'marcas'], 'readwrite')
  const marcas = t.objectStore('marcas')
  for (const otra of otras) {
    const [mia, obra] = await Promise.all([marcas.get(otra.id), t.objectStore('obras').get(otra.obraId)])
    if (obra?.borrada) continue
    if (!mia || otra.cambiada >= mia.cambiada) await marcas.put({ ...otra, pendiente: false })
  }
  await t.done
}

/** De una lista gana entero el último cambio. */
export async function recibirListas(otras: Lista[]): Promise<void> {
  const t = (await base()).transaction('listas', 'readwrite')
  for (const otra of otras) {
    const mia = await t.store.get(otra.id)
    if (!mia || otra.cambiada >= mia.cambiada) await t.store.put({ ...otra, pendiente: false })
  }
  await t.done
}
