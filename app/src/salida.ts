import { Capacitor } from '@capacitor/core'
import type { FilesystemPlugin, Directory } from '@capacitor/filesystem'

/** Un archivo que se escribe de a trozos para que lo use otra app o la persona. */
export interface Salida {
  escribir(trozo: Uint8Array): Promise<void>
  terminar(): Promise<Guardado>
  descartar(): Promise<void>
}

export interface Guardado {
  /** Dónde quedó, para mostrarlo. Falta si solo se puede compartir. */
  lugar?: string
  compartir?: () => Promise<void>
}

const CARPETA = 'Partitura'
const JUNTAR = 1 << 20

export async function crearSalida(nombre: string, tipo: string): Promise<Salida> {
  return Capacitor.isNativePlatform() ? enLaTablet(nombre) : enElNavegador(nombre, tipo)
}

function enElNavegador(nombre: string, tipo: string): Salida {
  const trozos: BlobPart[] = []
  return {
    escribir: async (t) => void trozos.push(t.slice()),
    async terminar() {
      const url = URL.createObjectURL(new Blob(trozos, { type: tipo }))
      const enlace = Object.assign(document.createElement('a'), { href: url, download: nombre })
      enlace.click()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      return { lugar: `Descargas › ${nombre}` }
    },
    descartar: async () => void trozos.splice(0),
  }
}

async function enLaTablet(nombre: string): Promise<Salida> {
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  const { directory, path } = await elegirLugar(Filesystem, Directory, nombre)
  let espera: Uint8Array[] = []
  let largo = 0
  const bajar = async () => {
    if (!largo) return
    const junto = new Uint8Array(largo)
    let en = 0
    for (const t of espera) {
      junto.set(t, en)
      en += t.length
    }
    espera = []
    largo = 0
    await Filesystem.appendFile({ path, directory, data: aBase64(junto) })
  }
  return {
    async escribir(trozo) {
      for (let i = 0; i < trozo.length; i += JUNTAR) {
        const parte = trozo.subarray(i, i + JUNTAR)
        espera.push(parte)
        largo += parte.length
        if (largo >= JUNTAR) await bajar()
      }
    },
    async terminar() {
      await bajar()
      const { uri } = await Filesystem.getUri({ path, directory })
      return {
        lugar: directory === Directory.Documents ? `Documentos › ${CARPETA} › ${nombre}` : undefined,
        async compartir() {
          const { Share } = await import('@capacitor/share')
          await Share.share({ title: nombre, files: [uri] }).catch((e: Error) => {
            if (!/cancel/i.test(e.message)) throw e // Cerrar el panel sin elegir no es un error.
          })
        },
      }
    },
    descartar: () => Filesystem.deleteFile({ path, directory }).catch(() => undefined),
  }
}

/** Documentos, si Android deja. Si no, un lugar temporal desde donde se puede compartir. */
async function elegirLugar(archivos: FilesystemPlugin, lugares: typeof Directory, nombre: string) {
  const path = `${CARPETA}/${nombre}`
  for (const directory of [lugares.Documents, lugares.Cache]) {
    try {
      await archivos.writeFile({ path, directory, data: '', recursive: true })
      return { directory, path }
    } catch (e) {
      if (directory === lugares.Cache) throw e
    }
  }
  throw new Error('No se pudo crear el archivo.')
}

const TRAMO = 0x8000

function aBase64(bytes: Uint8Array): string {
  let texto = ''
  for (let i = 0; i < bytes.length; i += TRAMO) texto += String.fromCharCode(...bytes.subarray(i, i + TRAMO))
  return btoa(texto)
}
