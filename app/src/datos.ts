import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction, type StoreNames } from 'idb'
import type { Tramo } from './anclas'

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

/** Dónde y cómo quedó abierta una obra. */
export interface Lectura {
  version: Version
  paginaPdf: number
  zoomPdf: number
  /** Primer compás a la vista. La página cambia con el tamaño; el compás, no. */
  compas: string
  tamano: number
  semitonos: number
  /** Partes movidas aparte u ocultas, por su identificador. */
  partes?: Record<string, AjusteDeParte>
  /** Compases que no se quieren ver, contados desde 1: del primero al último de cada tramo, en orden. */
  ocultos?: [number, number][]
  /** Cómo se escucha en este dispositivo. */
  sonido?: { pulso?: number; volumen?: Record<string, number> }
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
}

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

export type MarcaGuardada = Marca & Registro

export interface Archivo {
  obraId: string
  version: Version
  contenido: Contenido
  cambiado: number
  /** De cuándo es el contenido que ya está en la copia en línea. */
  subido?: number
}

/** Una obra con todo lo suyo. */
export interface Paquete { obra: Obra; archivos: Archivo[]; marcas: MarcaGuardada[] }

interface Esquema extends DBSchema {
  obras: { key: string; value: Obra }
  archivos: { key: [string, Version]; value: Archivo }
  marcas: { key: string; value: MarcaGuardada; indexes: { porObra: string } }
  paginas: { key: [string, number]; value: PaginaConvertida }
}

let conexion: Promise<IDBPDatabase<Esquema>> | undefined

function base() {
  return (conexion ??= openDB<Esquema>('partitura', 3, {
    async upgrade(db, anterior, _nueva, t) {
      if (anterior < 1) {
        db.createObjectStore('obras', { keyPath: 'id' })
        db.createObjectStore('archivos', { keyPath: ['obraId', 'version'] })
        db.createObjectStore('marcas', { keyPath: 'id' }).createIndex('porObra', 'obraId')
      }
      if (anterior < 2) db.createObjectStore('paginas', { keyPath: ['obraId', 'pagina'] })
      if (anterior && anterior < 3) await fecharCambios(t)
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

export async function crearObra(datos: { titulo: string; autor: string; version: Version; contenido: Contenido }): Promise<Obra> {
  const ahora = Date.now()
  const obra: Obra = {
    id: crypto.randomUUID(),
    titulo: datos.titulo,
    autor: datos.autor,
    archivos: { [datos.version]: ahora },
    creada: ahora,
    abierta: ahora,
    cambiada: ahora,
    pendiente: true,
    lectura: { version: datos.version, paginaPdf: 1, zoomPdf: 1, compas: '', tamano: 45, semitonos: 0 },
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
  await sumarVersion(id, version, contenido, (o) => ({ ...o, lectura: { ...o.lectura, version } }))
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

/** Por dónde iba queda en este dispositivo. El tono y las partes son de la obra y se sincronizan. */
export const guardarLectura = (id: string, lectura: Lectura) =>
  cambiar(id, (o) => {
    const compartido = ({ semitonos, partes, ocultos }: Lectura) => JSON.stringify([semitonos, partes, ocultos])
    return { ...o, lectura, abierta: Date.now(), ...(compartido(o.lectura) === compartido(lectura) ? {} : cambiada()) }
  })

export async function eliminarObra(id: string): Promise<void> {
  const t = (await base()).transaction(['obras', 'archivos', 'marcas', 'paginas'], 'readwrite')
  const obra = await t.objectStore('obras').get(id)
  if (obra) await vaciar(t, { ...obra, titulo: '', autor: '', archivos: {}, borrada: true, ...cambiada() })
  await t.done
}

type Escritura = IDBPTransaction<Esquema, ('obras' | 'archivos' | 'marcas' | 'paginas')[], 'readwrite'>

/** Borra todo lo de una obra y deja solo el aviso de que se borró. */
async function vaciar(t: Escritura, aviso: Obra): Promise<void> {
  const marcas = t.objectStore('marcas')
  const ids = await marcas.index('porObra').getAllKeys(aviso.id)
  await Promise.all([
    t.objectStore('obras').put(aviso),
    t.objectStore('archivos').delete(archivosDe(aviso.id)),
    ...ids.map((m) => marcas.delete(m)),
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
    salteadas: digital.salteadas,
    conMusica: digital.conMusica,
    abierta: mia.abierta,
    // Por dónde iba es de este dispositivo; el tono y lo que se ve, de la obra.
    lectura: { ...mia.lectura, semitonos: gana.lectura.semitonos, partes: gana.lectura.partes, ocultos: gana.lectura.ocultos },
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

// ---------------------------------------------------------------- sincronización

export async function leerPendientes(): Promise<{ obras: Obra[]; marcas: MarcaGuardada[] }> {
  const t = (await base()).transaction(['obras', 'marcas'])
  const [obras, marcas] = await Promise.all([t.objectStore('obras').getAll(), t.objectStore('marcas').getAll()])
  return { obras: obras.filter((o) => o.pendiente), marcas: marcas.filter((m) => m.pendiente) }
}

/** Al empezar con una cuenta no se sabe qué tiene: se ofrece todo. */
export async function marcarTodoPendiente(): Promise<void> {
  const t = (await base()).transaction(['obras', 'archivos', 'marcas'], 'readwrite')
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
export async function confirmarEnvio(obras: Obra[], marcas: MarcaGuardada[]): Promise<void> {
  const t = (await base()).transaction(['obras', 'marcas'], 'readwrite')
  for (const o of obras) {
    const mia = await t.objectStore('obras').get(o.id)
    if (mia?.cambiada === o.cambiada) await t.objectStore('obras').put({ ...mia, pendiente: false })
  }
  for (const m of marcas) {
    const mia = await t.objectStore('marcas').get(m.id)
    if (mia?.cambiada === m.cambiada) await t.objectStore('marcas').put({ ...mia, pendiente: false })
  }
  await t.done
}

/** Junta una obra que llegó de otro dispositivo, con los archivos que acá faltaban o eran más viejos. */
export async function recibirObra(otra: Obra, nuevos: Archivo[]): Promise<void> {
  const t = (await base()).transaction(['obras', 'archivos', 'marcas', 'paginas'], 'readwrite')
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
