import { Capacitor, registerPlugin } from '@capacitor/core'
import type { FilesystemPlugin, Directory } from '@capacitor/filesystem'
import { enIPhone } from './web'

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
  /** Abre el cuadro de impresión del dispositivo. */
  imprimir?: () => Promise<void>
}

const Imprimir = registerPlugin<{ imprimir(pedido: { uri: string; nombre: string }): Promise<void> }>('Imprimir')

const CARPETA = 'Partitura'
const JUNTAR = 1 << 20
const UN_DIA = 86_400_000

/** `soloEnviar`: no queda en Documentos, porque a la persona no le sirve ahí. `soloImprimir`: tampoco queda; si el navegador no puede imprimir un PDF, lo descarga. */
export async function crearSalida(nombre: string, tipo: string, { soloEnviar = false, soloImprimir = false } = {}): Promise<Salida> {
  return Capacitor.isNativePlatform() ? enLaTablet(nombre, soloEnviar || soloImprimir) : enElNavegador(nombre, tipo, soloImprimir && navigator.pdfViewerEnabled)
}

function enElNavegador(nombre: string, tipo: string, soloImprimir: boolean): Salida {
  const trozos: BlobPart[] = []
  return {
    escribir: async (t) => void trozos.push(t.slice()),
    async terminar() {
      const archivo = new File(trozos, nombre, { type: tipo })
      // En un iPhone, una descarga puede tapar la app. Su panel de compartir también guarda e imprime.
      if (enIPhone() && navigator.canShare?.({ files: [archivo] })) {
        const abrir = () => abrirPanel(archivo)
        return soloImprimir ? { imprimir: abrir } : { compartir: abrir }
      }
      if (soloImprimir) return { imprimir: () => imprimirEnMarco(URL.createObjectURL(archivo)) }
      descargar(archivo)
      return { lugar: `Descargas › ${nombre}` }
    },
    descartar: async () => void trozos.splice(0),
  }
}

function descargar(archivo: File) {
  const url = URL.createObjectURL(archivo)
  Object.assign(document.createElement('a'), { href: url, download: archivo.name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

async function abrirPanel(archivo: File): Promise<void> {
  await navigator.share({ files: [archivo] }).catch((e: DOMException) => {
    if (e.name === 'AbortError') return // Cerrar el panel sin elegir no es un error.
    if (e.name !== 'NotAllowedError') throw e
    descargar(archivo) // Pasó mucho desde el toque, y Safari ya no deja abrir el panel.
  })
}

/** El navegador imprime lo que muestra: el PDF va en un marco que no se ve, hasta la próxima impresión. */
async function imprimirEnMarco(url: string): Promise<void> {
  document.querySelector('iframe[data-imprimir]')?.remove()
  const marco = document.createElement('iframe')
  marco.dataset.imprimir = ''
  marco.style.cssText = 'position:fixed;width:1px;height:1px;left:-9999px;border:0'
  marco.src = url
  await new Promise((listo) => { marco.onload = listo; document.body.append(marco) })
  marco.contentWindow!.print()
}

async function enLaTablet(nombre: string, soloEnviar: boolean): Promise<Salida> {
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  // Hasta que está completo lleva otro nombre: cortar por la mitad no toca lo que ya había.
  const path = `${CARPETA}/${nombre}.incompleto`
  if (soloEnviar) await limpiarEnviados(Filesystem, Directory.Cache)
  const directory = await elegirLugar(Filesystem, soloEnviar ? [Directory.Cache] : [Directory.Documents, Directory.Cache], path)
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
      const final = await ponerNombre(Filesystem, directory, path, nombre)
      const { uri } = await Filesystem.getUri({ path: `${CARPETA}/${final}`, directory })
      return {
        lugar: directory === Directory.Documents ? `Documentos › ${CARPETA} › ${final}` : undefined,
        imprimir: () => Imprimir.imprimir({ uri, nombre: final }),
        async compartir() {
          const { Share } = await import('@capacitor/share')
          await Share.share({ title: final, files: [uri] }).catch((e: Error) => {
            if (!/cancel/i.test(e.message)) throw e // Cerrar el panel sin elegir no es un error.
          })
        },
      }
    },
    descartar: () => Filesystem.deleteFile({ path, directory }).catch(() => undefined),
  }
}

/** Documentos, si Android deja. Si no, un lugar temporal desde donde se puede compartir. */
async function elegirLugar(archivos: FilesystemPlugin, lugares: Directory[], path: string): Promise<Directory> {
  for (const directory of lugares) {
    try {
      await archivos.writeFile({ path, directory, data: '', recursive: true })
      return directory
    } catch (e) {
      if (directory === lugares.at(-1)) throw e
    }
  }
  throw new Error('No se pudo crear el archivo.')
}

/** La otra app puede tardar en leer lo que se le mandó: se borra recién al otro día. */
async function limpiarEnviados(archivos: FilesystemPlugin, directory: Directory): Promise<void> {
  const { files } = await archivos.readdir({ path: CARPETA, directory }).catch(() => ({ files: [] }))
  for (const f of files) {
    if (Date.now() - f.mtime > UN_DIA) await archivos.deleteFile({ path: `${CARPETA}/${f.name}`, directory }).catch(() => undefined)
  }
}

/** Nunca reemplaza: si el nombre está ocupado, agrega un número. */
async function ponerNombre(archivos: FilesystemPlugin, directory: Directory, path: string, nombre: string): Promise<string> {
  for (const intento of nombresPosibles(nombre)) {
    const destino = `${CARPETA}/${intento}`
    if (await archivos.stat({ path: destino, directory }).then(() => true, () => false)) continue
    // Android no muestra los archivos que dejó otra app, pero tampoco deja usar su nombre.
    if (await archivos.rename({ from: path, to: destino, directory, toDirectory: directory }).then(() => true, () => false)) return intento
  }
  throw new Error('No se pudo guardar el archivo en Documentos.')
}

export function nombresPosibles(nombre: string): string[] {
  const punto = nombre.lastIndexOf('.')
  return Array.from({ length: 50 }, (_, i) => (i ? `${nombre.slice(0, punto)} ${i + 1}${nombre.slice(punto)}` : nombre))
}

const TRAMO = 0x8000

function aBase64(bytes: Uint8Array): string {
  let texto = ''
  for (let i = 0; i < bytes.length; i += TRAMO) texto += String.fromCharCode(...bytes.subarray(i, i + TRAMO))
  return btoa(texto)
}
