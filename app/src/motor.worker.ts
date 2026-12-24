import createVerovioModule from 'verovio/wasm'
import { VerovioToolkit } from 'verovio/esm'
import type { Pedido, Respuesta, Vista } from './motor'

const herramienta = createVerovioModule().then((modulo) => new VerovioToolkit(modulo))

function aplicar(t: VerovioToolkit, v: Vista) {
  t.setOptions({
    scale: v.tamano,
    pageWidth: Math.round((v.ancho * 100) / v.tamano),
    pageHeight: Math.round((v.alto * 100) / v.tamano),
    pageMarginTop: 60,
    pageMarginBottom: 40,
    pageMarginLeft: 60,
    pageMarginRight: 60,
    breaks: 'auto',
    header: 'none',
    footer: 'none',
    lyricSize: 4.8,
    // Ids estables: las anotaciones se anclan a ellos y sobreviven a la transposición.
    xmlIdSeed: 1,
    transpose: v.semitonos ? intervalo(v.semitonos) : '',
  })
}

/** Verovio transpone por intervalo con nombre, no por semitonos. */
function intervalo(semitonos: number): string {
  const n = Math.abs(semitonos)
  const nombres = ['P1', 'm2', 'M2', 'm3', 'M3', 'P4', 'd5', 'P5', 'm6', 'M6', 'm7', 'M7']
  const base = nombres[n % 12]!
  const octavas = Math.floor(n / 12)
  return (semitonos < 0 ? '-' : '+') + base[0] + (Number(base.slice(1)) + octavas * 7)
}

self.onmessage = async ({ data }: MessageEvent<Pedido>) => {
  let respuesta: Respuesta
  try {
    const t = await herramienta
    const inicio = performance.now()
    if (data.tipo === 'abrir') {
      aplicar(t, data.vista)
      if (!t.loadData(data.musicxml)) throw new Error('No se pudo leer la partitura.')
      respuesta = { id: data.id, ok: true, paginas: t.getPageCount(), ms: performance.now() - inicio }
    } else {
      respuesta = { id: data.id, ok: true, svg: t.renderToSVG(data.pagina), ms: performance.now() - inicio }
    }
  } catch (e) {
    respuesta = { id: data.id, ok: false, error: e instanceof Error ? e.message : String(e) }
  }
  self.postMessage(respuesta)
}
