import { unzipSync, Zip, ZipDeflate, ZipPassThrough } from 'fflate'
import * as datos from './datos'
import type { Contenido, MarcaGuardada, Obra, Version } from './datos'

/** Lo que describe la copia. Los archivos van sueltos en carpetas, para poder usarlos sin la app. */
interface Indice {
  formato: number
  creada: number
  obras: { obra: Obra; marcas: MarcaGuardada[]; archivos: { version: Version; ruta: string; cambiado: number }[] }[]
}

const FORMATO = 1
const INDICE = 'partitura.json'
const EXTENSION: Record<Version, string> = { pdf: 'original.pdf', digital: 'digital.musicxml' }

const aBytes = (c: Contenido) => (typeof c === 'string' ? new TextEncoder().encode(c) : new Uint8Array(c))

/** Un nombre de carpeta que sirva en cualquier sistema y no se repita. */
function nombrarCarpeta(titulo: string, usadas: Set<string>): string {
  const limpio = titulo.replace(/[\\/:*?"<>|\p{Cc}]/gu, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|\.+$/g, '').slice(0, 80) || 'Sin título'
  let nombre = limpio
  for (let i = 2; usadas.has(nombre.toLowerCase()); i++) nombre = `${limpio} (${i})`
  usadas.add(nombre.toLowerCase())
  return nombre
}

/** Escribe toda la biblioteca en un ZIP, de a una obra por vez para no llenar la memoria. */
export async function guardarCopia(escribir: (trozo: Uint8Array) => Promise<void>, alAvanzar?: (hechas: number, total: number) => void): Promise<void> {
  const cola: Uint8Array[] = []
  let falla: Error | undefined
  const zip = new Zip((error, trozo) => {
    if (error) falla = error
    else cola.push(trozo)
  })
  const vaciar = async () => {
    if (falla) throw falla
    for (const trozo of cola.splice(0)) await escribir(trozo)
  }
  const sumar = async (ruta: string, contenido: Uint8Array, comprimir: boolean) => {
    const entrada = comprimir ? new ZipDeflate(ruta, { level: 6 }) : new ZipPassThrough(ruta)
    zip.add(entrada)
    entrada.push(contenido, true)
    await vaciar()
  }

  const obras = await datos.listarObras()
  const indice: Indice = { formato: FORMATO, creada: Date.now(), obras: [] }
  const usadas = new Set<string>()
  for (const [i, { id }] of obras.entries()) {
    alAvanzar?.(i, obras.length)
    const { obra, archivos, marcas } = await datos.leerPaquete(id)
    const carpeta = nombrarCarpeta(obra.titulo, usadas)
    const guardados = []
    for (const a of archivos) {
      const ruta = `${carpeta}/${EXTENSION[a.version]}`
      await sumar(ruta, aBytes(a.contenido), a.version === 'digital')
      guardados.push({ version: a.version, ruta, cambiado: a.cambiado })
    }
    indice.obras.push({ obra, marcas, archivos: guardados })
  }
  await sumar(INDICE, aBytes(JSON.stringify(indice)), true)
  zip.end()
  await vaciar()
  alAvanzar?.(obras.length, obras.length)
}

export interface Recuperado { obras: number; marcas: number; total: number }

/** Trae a la biblioteca lo que falte de una copia. */
export async function recuperarCopia(contenido: Uint8Array): Promise<Recuperado> {
  const sacar = (ruta: string) => unzipSync(contenido, { filter: (f) => f.name === ruta })[ruta]
  let indice: Indice
  try {
    indice = JSON.parse(new TextDecoder().decode(sacar(INDICE)!))
    if (!Array.isArray(indice.obras)) throw new Error()
  } catch {
    throw new Error('Ese archivo no es una copia de Partitura.')
  }
  if (indice.formato > FORMATO) throw new Error('Esa copia es de una versión más nueva de Partitura. Actualizá la app.')
  const resultado: Recuperado = { obras: 0, marcas: 0, total: indice.obras.length }
  for (const { obra, marcas, archivos } of indice.obras) {
    const leidos = archivos.map(({ version, ruta, cambiado }) => {
      const bytes = sacar(ruta)
      if (!bytes) throw new Error(`La copia está incompleta: falta “${ruta}”.`)
      return { obraId: obra.id, version, cambiado, contenido: version === 'digital' ? new TextDecoder().decode(bytes) : bytes.slice().buffer }
    })
    const r = await datos.recuperar({ obra, marcas, archivos: leidos })
    if (r.obra) resultado.obras++
    resultado.marcas += r.marcas
  }
  return resultado
}
