import type { MouseEvent } from 'react'
import type { Lectura } from './datos'
import type { Anotar } from './Hoja'

export interface Tiempos { preparar?: number; pagina?: number }

/** Lo que comparten el lector de PDF y el de partitura digital. */
export interface PropsVista extends Anotar {
  lectura: Lectura
  alLeer: (cambio: Partial<Lectura>) => void
  alFallar: (mensaje: string) => void
  alCronometrar: (t: Tiempos) => void
}

/** Tocar el cuarto izquierdo de la pantalla retrocede; el derecho, avanza. */
export function ladoTocado(e: MouseEvent<HTMLElement>): -1 | 0 | 1 {
  const r = e.currentTarget.getBoundingClientRect()
  const x = (e.clientX - r.left) / r.width
  return x < 0.25 ? -1 : x > 0.75 ? 1 : 0
}
