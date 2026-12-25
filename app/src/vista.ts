import type { MouseEvent } from 'react'
import type { Lectura } from './datos'
import type { Anotar } from './Hoja'
import type { Vista } from './motor'
import type { Medidas } from './useMedidas'

export interface Tiempos { preparar?: number; pagina?: number }

/** Lo que comparten el lector de PDF y el de partitura digital. */
export interface PropsVista extends Anotar {
  lectura: Lectura
  alLeer: (cambio: Partial<Lectura>) => void
  alFallar: (mensaje: string) => void
  alCronometrar: (t: Tiempos) => void
  /** Se abre en la última página, porque se viene de la obra que sigue. */
  enElFinal?: boolean
  /** Si se muestra el botón que da la nota. */
  conNota?: boolean
  /** Si se pasa de a media página. */
  media?: boolean
  /** Se quiso seguir más allá de la última página (1) o de la primera (-1). */
  alPasarse?: (paso: 1 | -1) => void
}

/** Cómo se dibuja una partitura digital. */
export const vistaDe = (medidas: Medidas, { tamano, semitonos, partes, ocultos }: Lectura): Vista => ({ ...medidas, tamano, semitonos, partes, ocultos })

/** Tocar el cuarto izquierdo de la pantalla retrocede; el derecho, avanza. */
export function ladoTocado(e: MouseEvent<HTMLElement>): -1 | 0 | 1 {
  const r = e.currentTarget.getBoundingClientRect()
  const x = (e.clientX - r.left) / r.width
  return x < 0.25 ? -1 : x > 0.75 ? 1 : 0
}
