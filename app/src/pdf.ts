import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import urlDelWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs?url'
import { ANCHO_DE_MEDIDA, medirTinta, type Tinta } from './tinta'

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
  dibujar(pagina: number, ancho: number, densidad: number, maximo?: number): Promise<HTMLCanvasElement>
  /** Dónde está la música en la página. */
  tinta(pagina: number): Promise<Tinta>
  cerrar(): void
}

const adelantados = new WeakMap<ArrayBuffer, Promise<Pdf>>()

/** Abre un PDF y dibuja su primera página antes de que haga falta. Devuelve cómo soltarlo si al final no se usa. */
export function adelantarPdf(contenido: ArrayBuffer, medir: (pdf: Pdf) => Promise<number>): () => void {
  const lista = abrir(contenido).then(async (pdf): Promise<Pdf> => {
    const ancho = await medir(pdf)
    const densidad = window.devicePixelRatio || 1
    let primera: HTMLCanvasElement | undefined = await pdf.dibujar(1, ancho, densidad)
    return {
      ...pdf,
      async dibujar(n, a, d, maximo) {
        const hecha = n === 1 && a === ancho && d === densidad ? primera : undefined
        if (!hecha) return pdf.dibujar(n, a, d, maximo)
        primera = undefined
        return hecha
      },
    }
  })
  lista.catch(() => undefined) // El error se muestra al abrirlo.
  adelantados.set(contenido, lista)
  return () => {
    if (adelantados.delete(contenido)) lista.then((p) => p.cerrar(), () => undefined)
  }
}

export function abrirPdf(contenido: ArrayBuffer): Promise<Pdf> {
  const lista = adelantados.get(contenido)
  adelantados.delete(contenido)
  return lista ?? abrir(contenido)
}

async function abrir(contenido: ArrayBuffer): Promise<Pdf> {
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
  async function dibujar(pagina: number, ancho: number, densidad: number, maximo = MAX_PIXELES): Promise<HTMLCanvasElement> {
    const hoja = await documento.getPage(pagina)
    const natural = hoja.getViewport({ scale: 1 })
    const alto = (ancho * natural.height) / natural.width
    const escala = Math.min(densidad, Math.sqrt(maximo / (ancho * alto)))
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
  }

  const medidas = new Map<number, Promise<Tinta>>()
  return {
    paginas: documento.numPages,
    async medidas(pagina) {
      const { width, height } = (await documento.getPage(pagina)).getViewport({ scale: 1 })
      return { ancho: width, alto: height }
    },
    dibujar,
    tinta(pagina) {
      const lista = medidas.get(pagina) ?? dibujar(pagina, ANCHO_DE_MEDIDA, 1).then((c) => {
        const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height)
        const alfa = new Uint8Array(c.width * c.height)
        for (let i = 0; i < alfa.length; i++) alfa[i] = data[i * 4 + 3]!
        return medirTinta(alfa, c.width, c.height)
      })
      medidas.set(pagina, lista)
      lista.catch(() => medidas.delete(pagina))
      return lista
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
