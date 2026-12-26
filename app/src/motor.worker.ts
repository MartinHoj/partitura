import createVerovioModule from 'verovio/wasm'
import { VerovioToolkit } from 'verovio/esm'
import type { Pedido, Respuesta, Vista } from './motor'
import { compasALaVista, compasDibujado, silenciosJuntos, verComo } from './partes'

const herramienta = createVerovioModule().then((modulo) => new VerovioToolkit(modulo))

function aplicar(t: VerovioToolkit, v: Vista) {
  t.setOptions({
    scale: v.tamano,
    pageWidth: Math.round((v.ancho * 100) / v.tamano),
    pageHeight: v.tramo ? 60000 : Math.round((v.alto * 100) / v.tamano),
    pageMarginTop: 60,
    pageMarginBottom: 40,
    pageMarginLeft: 60,
    pageMarginRight: 60,
    breaks: 'auto',
    header: 'none',
    footer: 'none',
    lyricSize: 4.8,
    xmlIdSeed: 1,
    adjustPageHeight: !!v.tramo,
  })
  t.select(v.tramo ? { measureRange: `${v.tramo.desde}-${v.tramo.hasta}` } : {})
}

self.onmessage = async ({ data }: MessageEvent<Pedido>) => {
  let respuesta: Respuesta
  try {
    const t = await herramienta
    const inicio = performance.now()
    if (data.tipo === 'abrir') {
      aplicar(t, data.vista)
      const { semitonos, partes, ocultos, tramo } = data.vista
      if (!t.loadData(verComo(data.musicxml, semitonos, partes, ocultos, !!tramo))) throw new Error('No se pudo leer la partitura.')
      const pagina = Math.max(1, data.compas ? t.getPageWithElement(compasDibujado(compasALaVista(data.compas, ocultos), silenciosJuntos(data.musicxml, ocultos))) : 1)
      respuesta = { id: data.id, ok: true, paginas: t.getPageCount(), pagina, ms: performance.now() - inicio }
    } else if (data.tipo === 'buscar') {
      respuesta = { id: data.id, ok: true, pagina: t.getPageWithElement(data.compas), ms: performance.now() - inicio }
    } else {
      respuesta = { id: data.id, ok: true, svg: t.renderToSVG(data.pagina), ms: performance.now() - inicio }
    }
  } catch (e) {
    respuesta = { id: data.id, ok: false, error: e instanceof Error ? e.message : String(e) }
  }
  self.postMessage(respuesta)
}
