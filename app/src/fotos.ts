import { escribirPdf } from './escribirPdf'
import { tituloDeArchivo } from './importar'

/** Alcanza para leer bien una hoja A4 y no hace un archivo enorme. */
const MAX_LADO = 3000
const CALIDAD = 0.85
/** El ancho de una hoja A4, en puntos. */
const ANCHO = 595

/** Reconoce una foto por su contenido: JPEG, PNG, WebP o HEIC. */
export async function esFoto(archivo: Blob): Promise<boolean> {
  const b = new Uint8Array(await archivo.slice(0, 12).arrayBuffer())
  const texto = String.fromCharCode(...b)
  return (b[0] === 0xff && b[1] === 0xd8) || texto.startsWith('\x89PNG') || (texto.startsWith('RIFF') && texto.endsWith('WEBP')) || /^ftyp(hei|hev|mif)/.test(texto.slice(4))
}

/** Las fotos elegidas juntas son las hojas de una sola obra, en el orden de sus nombres. Lo demás va por separado. */
export async function agrupar(archivos: File[]): Promise<File[][]> {
  const cuales = await Promise.all(archivos.map(esFoto))
  const fotos = archivos.filter((_, i) => cuales[i]).sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }))
  return [...(fotos.length ? [fotos] : []), ...archivos.filter((_, i) => !cuales[i]).map((a) => [a])]
}

/** El nombre que pone una cámara no dice nada. */
export function tituloDeFotos(nombre: string): string {
  const titulo = tituloDeArchivo(nombre)
  return /^(img|pxl|dsc|dscn|image|foto|photo|picture)?[\s\d.()-]*(wa\d+)?$/i.test(titulo) ? 'Partitura en fotos' : titulo
}

export async function fotosAPdf(fotos: Blob[]): Promise<ArrayBuffer> {
  const paginas: Pagina[] = []
  for (const foto of fotos) paginas.push(await achicar(foto))
  return armarPdf(paginas)
}

interface Pagina { jpeg: Uint8Array; ancho: number; alto: number }

/** Pasa la foto a JPEG. Al dibujarla queda derecha: la cámara la guarda acostada y solo anota cómo girarla. */
async function achicar(foto: Blob): Promise<Pagina> {
  const imagen = await createImageBitmap(foto).catch(() => {
    throw new Error('No se pudo leer la foto. Probá guardarla como JPG.')
  })
  const escala = Math.min(1, MAX_LADO / Math.max(imagen.width, imagen.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(imagen.width * escala)
  canvas.height = Math.round(imagen.height * escala)
  const lapiz = canvas.getContext('2d')!
  lapiz.fillStyle = '#fff'
  lapiz.fillRect(0, 0, canvas.width, canvas.height)
  lapiz.drawImage(imagen, 0, 0, canvas.width, canvas.height)
  imagen.close()
  const jpeg = await new Promise<Blob | null>((listo) => canvas.toBlob(listo, 'image/jpeg', CALIDAD))
  if (!jpeg) throw new Error('No se pudo leer la foto. Probá con una más chica.')
  return { jpeg: new Uint8Array(await jpeg.arrayBuffer()), ancho: canvas.width, alto: canvas.height }
}

/** Un PDF con una foto por página. Guarda el JPEG tal cual, sin volver a comprimirlo. */
export async function armarPdf(paginas: Pagina[]): Promise<ArrayBuffer> {
  const partes: BlobPart[] = []
  const pdf = escribirPdf((t) => void partes.push(t as Uint8Array<ArrayBuffer>))
  // Una hoja acostada tiene el largo de la A4.
  for (const p of paginas) await pdf.pagina({ ...p, puntos: p.ancho > p.alto ? 842 : ANCHO })
  await pdf.terminar()
  return new Blob(partes).arrayBuffer()
}
