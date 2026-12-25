import type { Lectura, Marca } from './datos'
import { separarRenglones, type Renglon } from './mitades'
import type { Pdf } from './pdf'
import { ENTERA, type Recorte } from './tinta'
import type { Medidas } from './useMedidas'

/** Con menos que esto no vale la pena: la página cambiaría de tamaño para nada. */
const GANANCIA = 1.03
/** El primer paso de A+ se detiene en todo el ancho, si queda cerca. */
const PRIMER_PASO = 1.25

/** Una página lista para mostrar: la hoja entera mide `ancho` × `alto`, y se ve solo el recorte. */
export interface MedidaDeLamina {
  ancho: number
  alto: number
  recorte: Recorte
  /** Los renglones, en píxeles de lo que se ve. Solo si hacen falta para pasar de a media página. */
  renglones?: Renglon[]
}

/** Cuánto mide de ancho la parte que se ve. */
function anchoALaVista(medidas: Medidas, proporcion: number, zoom: number): number {
  // Acostada, la hoja entera no se leería: ocupa todo el ancho y se avanza de a tramos.
  if (medidas.ancho > medidas.alto) return medidas.ancho * zoom
  const entera = Math.min(medidas.ancho, medidas.alto / proporcion)
  const grande = entera * zoom
  return zoom > 1 && zoom <= PRIMER_PASO && medidas.ancho > entera * 1.05 ? Math.min(grande, medidas.ancho) : grande
}

/** Hasta dónde llegan las anotaciones de una página: una hecha en el margen no puede quedar afuera. */
export function cuadroDeMarcas(marcas: Marca[], pagina: number, proporcion: number): Recorte | undefined {
  let r: Recorte | undefined
  for (const m of marcas) {
    for (const { compas, puntos } of m.tramos) {
      if (compas !== `p${pagina}`) continue
      const [mitadX, mitadY] = [(m.grosor * proporcion) / 2, m.grosor / 2]
      // El texto sigue hacia la derecha: unas seis décimas de su alto por letra.
      const largo = m.herramienta === 'texto' ? m.contenido!.length * m.grosor * proporcion * 0.6 : 0
      for (const { x, y } of puntos) {
        r = {
          x0: Math.min(r?.x0 ?? 1, x - mitadX), y0: Math.min(r?.y0 ?? 1, y - mitadY),
          x1: Math.max(r?.x1 ?? 0, x + mitadX + largo), y1: Math.max(r?.y1 ?? 0, y + mitadY),
        }
      }
    }
  }
  return r
}

export function elegirRecorte(tinta: Recorte, marcas: Recorte | undefined, medidas: Medidas, proporcion: number): Recorte {
  const r = marcas
    ? { x0: Math.max(0, Math.min(tinta.x0, marcas.x0)), y0: Math.max(0, Math.min(tinta.y0, marcas.y0)), x1: Math.min(1, Math.max(tinta.x1, marcas.x1)), y1: Math.min(1, Math.max(tinta.y1, marcas.y1)) }
    : tinta
  const agranda = anchoALaVista(medidas, proporcionDe(r, proporcion), 1) / (r.x1 - r.x0) / anchoALaVista(medidas, proporcion, 1)
  return agranda >= GANANCIA ? r : ENTERA
}

const proporcionDe = (r: Recorte, proporcion: number) => (proporcion * (r.y1 - r.y0)) / (r.x1 - r.x0)

export async function medirLamina(pdf: Pdf, pagina: number, medidas: Medidas, { zoomPdf, sinMargenes }: Pick<Lectura, 'zoomPdf' | 'sinMargenes'>, marcas: Marca[], conRenglones = false): Promise<MedidaDeLamina> {
  const hoja = await pdf.medidas(pagina)
  const proporcion = hoja.alto / hoja.ancho
  const tinta = sinMargenes || conRenglones ? await pdf.tinta(pagina) : undefined
  const recorte = sinMargenes ? elegirRecorte(tinta!.recorte, cuadroDeMarcas(marcas, pagina, proporcion), medidas, proporcion) : ENTERA
  const ancho = Math.floor(anchoALaVista(medidas, proporcionDe(recorte, proporcion), zoomPdf) / (recorte.x1 - recorte.x0))
  const alto = Math.floor(ancho * proporcion)
  const enPantalla = (y: number) => (y - recorte.y0) * alto
  const renglones = conRenglones ? separarRenglones(tinta!.filas).map((r) => ({ arriba: enPantalla(r.arriba), abajo: enPantalla(r.abajo) })) : undefined
  return { ancho, alto, recorte, renglones }
}
