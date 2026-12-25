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
export function armarPdf(paginas: Pagina[]): ArrayBuffer {
  const partes: Uint8Array[] = []
  const lugares: number[] = []
  let largo = 0
  const escribir = (s: string | Uint8Array) => {
    const b = typeof s === 'string' ? new TextEncoder().encode(s) : s
    partes.push(b)
    largo += b.length
  }
  const objeto = (n: number, ...contenido: (string | Uint8Array)[]) => {
    lugares[n] = largo
    escribir(`${n} 0 obj\n`)
    contenido.forEach(escribir)
    escribir('\nendobj\n')
  }
  escribir('%PDF-1.4\n')
  objeto(1, '<< /Type /Catalog /Pages 2 0 R >>')
  objeto(2, `<< /Type /Pages /Count ${paginas.length} /Kids [${paginas.map((_, i) => `${3 + 3 * i} 0 R`).join(' ')}] >>`)
  paginas.forEach(({ jpeg, ancho, alto }, i) => {
    const n = 3 + 3 * i
    // Una hoja acostada tiene el largo de la A4.
    const puntos = ancho > alto ? 842 : ANCHO
    const medidas = `${puntos} ${((puntos * alto) / ancho).toFixed(2)}`
    const dibujo = `q ${medidas.replace(' ', ' 0 0 ')} 0 0 cm /F Do Q`
    objeto(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${medidas}] /Resources << /XObject << /F ${n + 1} 0 R >> >> /Contents ${n + 2} 0 R >>`)
    objeto(n + 1, `<< /Type /XObject /Subtype /Image /Width ${ancho} /Height ${alto} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, '\nendstream')
    objeto(n + 2, `<< /Length ${dibujo.length} >>\nstream\n${dibujo}\nendstream`)
  })
  const indice = largo
  const total = 3 + 3 * paginas.length
  escribir(`xref\n0 ${total}\n0000000000 65535 f \n${lugares.slice(1).map((l) => `${String(l).padStart(10, '0')} 00000 n \n`).join('')}`)
  escribir(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${indice}\n%%EOF\n`)

  const pdf = new Uint8Array(largo)
  let lugar = 0
  for (const p of partes) {
    pdf.set(p, lugar)
    lugar += p.length
  }
  return pdf.buffer
}
