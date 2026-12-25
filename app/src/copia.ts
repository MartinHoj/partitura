import * as datos from './datos'
import type { Lista, MarcaGuardada, Obra, Version } from './datos'
import { esRegistro, guardarRegistro, leerRegistro, type Registro } from './registro'
import { crearZip, EXTENSION, INDICE, nombrarCarpeta, sacar } from './zip'

/** Lo que describe la copia. Los archivos van sueltos en carpetas, para poder usarlos sin la app. */
interface Indice {
  formato: number
  creada: number
  obras: { obra: Obra; marcas: MarcaGuardada[]; archivos: { version: Version; ruta: string; cambiado: number }[] }[]
  /** Las copias anteriores no las tienen. */
  listas?: Lista[]
  /** El registro de su voz, si lo marcó. */
  registro?: Registro
}

const FORMATO = 1

/** Escribe toda la biblioteca en un ZIP, de a una obra por vez para no llenar la memoria. */
export async function guardarCopia(escribir: (trozo: Uint8Array) => Promise<void>, alAvanzar?: (hechas: number, total: number) => void): Promise<void> {
  const zip = crearZip(escribir)
  const obras = await datos.listarObras()
  const indice: Indice = { formato: FORMATO, creada: Date.now(), obras: [], listas: await datos.listarListas(), registro: leerRegistro() }
  const usadas = new Set<string>()
  for (const [i, { id }] of obras.entries()) {
    alAvanzar?.(i, obras.length)
    const { obra, archivos, marcas } = await datos.leerPaquete(id)
    const carpeta = nombrarCarpeta(obra.titulo, usadas)
    const guardados = []
    for (const a of archivos) {
      const ruta = `${carpeta}/${EXTENSION[a.version]}`
      await zip.sumar(ruta, a.contenido)
      guardados.push({ version: a.version, ruta, cambiado: a.cambiado })
    }
    indice.obras.push({ obra, marcas, archivos: guardados })
  }
  await zip.sumar(INDICE, JSON.stringify(indice))
  await zip.terminar()
  alAvanzar?.(obras.length, obras.length)
}

export interface Recuperado { obras: number; marcas: number; listas: number; total: number }

/** Trae a la biblioteca lo que falte de una copia. */
export async function recuperarCopia(contenido: Uint8Array): Promise<Recuperado> {
  let indice: Indice & { tipo?: string }
  try {
    indice = JSON.parse(new TextDecoder().decode(sacar(contenido, INDICE)!))
    if (!Array.isArray(indice.obras)) throw new Error()
  } catch {
    throw new Error('Ese archivo no es una copia de Partitura.')
  }
  if (indice.tipo === 'compartida') throw new Error('Es una obra que te mandaron, no una copia. Agregala con el botón Agregar.')
  if (indice.formato > FORMATO) throw new Error('Esa copia es de una versión más nueva de Partitura. Actualizá la app.')
  const resultado: Recuperado = { obras: 0, marcas: 0, listas: 0, total: indice.obras.length }
  for (const { obra, marcas, archivos } of indice.obras) {
    const leidos = archivos.map(({ version, ruta, cambiado }) => {
      const bytes = sacar(contenido, ruta)
      if (!bytes) throw new Error(`La copia está incompleta: falta “${ruta}”.`)
      return { obraId: obra.id, version, cambiado, contenido: version === 'digital' ? new TextDecoder().decode(bytes) : bytes.slice().buffer }
    })
    const r = await datos.recuperar({ obra, marcas, archivos: leidos })
    if (r.obra) resultado.obras++
    resultado.marcas += r.marcas
  }
  for (const l of indice.listas ?? []) if (await datos.recuperarLista(l)) resultado.listas++
  if (!leerRegistro() && esRegistro(indice.registro)) guardarRegistro(indice.registro)
  return resultado
}
