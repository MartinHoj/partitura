import { unzipSync, Zip, ZipDeflate, ZipPassThrough } from 'fflate'
import type { Contenido, Version } from './datos'

/** Cómo se llama cada archivo adentro de una copia o de una obra compartida. */
export const EXTENSION: Record<Version, string> = { pdf: 'original.pdf', digital: 'digital.musicxml' }
export const INDICE = 'partitura.json'

const aBytes = (c: Contenido) => (typeof c === 'string' ? new TextEncoder().encode(c) : new Uint8Array(c))

/** Escribe un ZIP de a un archivo por vez, para no llenar la memoria. */
export function crearZip(escribir: (trozo: Uint8Array) => Promise<void>) {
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
  return {
    async sumar(ruta: string, contenido: Contenido) {
      // Un PDF ya viene comprimido.
      const entrada = typeof contenido === 'string' ? new ZipDeflate(ruta, { level: 6 }) : new ZipPassThrough(ruta)
      zip.add(entrada)
      entrada.push(aBytes(contenido), true)
      await vaciar()
    },
    async terminar() {
      zip.end()
      await vaciar()
    },
  }
}

/** Un nombre de carpeta que sirva en cualquier sistema y no se repita. */
export function nombrarCarpeta(titulo: string, usadas: Set<string>): string {
  const limpio = titulo.replace(/[\\/:*?"<>|\p{Cc}]/gu, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|\.+$/g, '').slice(0, 80) || 'Sin título'
  let nombre = limpio
  for (let i = 2; usadas.has(nombre.toLowerCase()); i++) nombre = `${limpio} (${i})`
  usadas.add(nombre.toLowerCase())
  return nombre
}

/** Descomprime un solo archivo. `maximo`, en bytes: uno chico puede traer adentro algo enorme. */
export function sacar(zip: Uint8Array, ruta: string, maximo = Infinity): Uint8Array | undefined {
  return unzipSync(zip, {
    filter: (f) => {
      if (f.name !== ruta) return false
      if (f.originalSize > maximo) throw new Error('El archivo es demasiado grande.')
      return true
    },
  })[ruta]
}
