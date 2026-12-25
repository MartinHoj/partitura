import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import urlDelWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs?url'

/** Tope por página: más que esto no se nota en la tablet y consume mucha memoria. */
const MAX_PIXELES = 6_000_000

async function cargar() {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = urlDelWorker
  return pdfjs
}

export interface Pdf {
  paginas: number
  medidas(pagina: number): Promise<{ ancho: number; alto: number }>
  dibujar(pagina: number, ancho: number, densidad: number): Promise<HTMLCanvasElement>
  cerrar(): void
}

export async function abrirPdf(contenido: ArrayBuffer): Promise<Pdf> {
  const pdfjs = await cargar()
  const recursos = new URL('pdfjs/', document.baseURI).href
  const tarea = pdfjs.getDocument({
    data: new Uint8Array(contenido.slice(0)), // PDF.js se queda con los datos que recibe.
    cMapUrl: `${recursos}cmaps/`,
    standardFontDataUrl: `${recursos}standard_fonts/`,
    wasmUrl: `${recursos}wasm/`,
    iccUrl: `${recursos}iccs/`,
  })
  let documento: PDFDocumentProxy
  try {
    documento = await tarea.promise
  } catch (e) {
    const clave = e instanceof Error && e.name === 'PasswordException'
    throw new Error(clave ? 'El PDF tiene contraseña. Guardá una copia sin contraseña.' : 'El PDF está dañado.')
  }
  return {
    paginas: documento.numPages,
    async medidas(pagina) {
      const { width, height } = (await documento.getPage(pagina)).getViewport({ scale: 1 })
      return { ancho: width, alto: height }
    },
    async dibujar(pagina, ancho, densidad) {
      const hoja = await documento.getPage(pagina)
      const natural = hoja.getViewport({ scale: 1 })
      const alto = (ancho * natural.height) / natural.width
      const escala = Math.min(densidad, Math.sqrt(MAX_PIXELES / (ancho * alto)))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(ancho * escala)
      canvas.height = Math.round(alto * escala)
      const g = canvas.getContext('2d', { willReadFrequently: true })!
      await hoja.render({
        // Con `canvas`, PDF.js crea un contexto opaco y el papel taparía las marcas.
        canvas: null,
        canvasContext: g,
        viewport: hoja.getViewport({ scale: canvas.width / natural.width }),
        background: 'rgba(0,0,0,0)',
      }).promise
      quitarBlanco(g)
      return canvas
    },
    cerrar: () => void tarea.destroy(),
  }
}

/** Vuelve transparente el papel, para que las marcas se vean por debajo de la tinta aun en un escaneo. */
function quitarBlanco(g: CanvasRenderingContext2D) {
  const imagen = g.getImageData(0, 0, g.canvas.width, g.canvas.height)
  aTinta(imagen.data)
  g.putImageData(imagen, 0, 0)
}

/** Reescribe cada píxel como la tinta que, sobre papel blanco, da el mismo color. */
export function aTinta(p: Uint8ClampedArray) {
  for (let i = 0; i < p.length; i += 4) {
    const a = p[i + 3]!
    if (a === 0) continue
    const r = p[i]!, v = p[i + 1]!, z = p[i + 2]!
    const menor = r < v ? (r < z ? r : z) : v < z ? v : z
    if (menor === 0) continue
    if (menor === 255) {
      p[i + 3] = 0
      continue
    }
    const tinta = 255 - menor
    p[i] = ((r - menor) * 255) / tinta
    p[i + 1] = ((v - menor) * 255) / tinta
    p[i + 2] = ((z - menor) * 255) / tinta
    p[i + 3] = (tinta * a) / 255
  }
}
