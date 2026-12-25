import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core'
import { useState } from 'react'

/** Los colores de cada fondo y de cada color están en `estilo.css`. */
export const FONDOS = { claro: 'Claro', sepia: 'Sepia', oscuro: 'Oscuro', negro: 'Negro' } as const
export const COLORES = { azul: 'Azul', verde: 'Verde', bordo: 'Bordó', violeta: 'Violeta', gris: 'Gris' } as const
export type Fondo = keyof typeof FONDOS

export interface Aspecto {
  /** `auto` es claro u oscuro, según el tema de la tablet. */
  tema: Fondo | 'auto'
  color: keyof typeof COLORES
  /** Deja la partitura en papel blanco, sea cual sea el fondo. */
  papelBlanco: boolean
  /** Saca de la hoja el botón que da la nota. */
  sinNota?: boolean
  /** Pasa de a media página: arriba la que sigue, abajo la que se está leyendo. */
  mediaPagina?: boolean
}

/** Es de cada dispositivo: no viaja con las obras. */
const GUARDADO = 'aspecto'
const INICIAL: Aspecto = { tema: 'claro', color: 'azul', papelBlanco: false }

export const leerAspecto = (): Aspecto => ({ ...INICIAL, ...(JSON.parse(localStorage.getItem(GUARDADO) ?? '{}') as Partial<Aspecto>) })

export function resolver({ tema, papelBlanco }: Aspecto, tabletOscura: boolean): { app: Fondo; hoja: Fondo } {
  const app = tema === 'auto' ? (tabletOscura ? 'oscuro' : 'claro') : tema
  return { app, hoja: papelBlanco ? 'claro' : app }
}

function aplicar() {
  const aspecto = leerAspecto()
  const { app, hoja } = resolver(aspecto, matchMedia('(prefers-color-scheme: dark)').matches)
  const raiz = document.documentElement
  Object.assign(raiz.dataset, { fondo: app, hoja, color: aspecto.color })
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = getComputedStyle(raiz).getPropertyValue('--fondo')
  // La hora y la batería se dibujan sobre el fondo de la app.
  const oscura = app === 'oscuro' || app === 'negro'
  if (Capacitor.isNativePlatform()) void SystemBars.setStyle({ style: oscura ? SystemBarsStyle.Dark : SystemBarsStyle.Light })
}

/** Pone el aspecto guardado y sigue los cambios de la tablet. */
export function iniciarAspecto() {
  aplicar()
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', aplicar)
}

export function useAspecto(): [Aspecto, (cambio: Partial<Aspecto>) => void] {
  const [aspecto, setAspecto] = useState(leerAspecto)
  return [aspecto, (cambio) => {
    const nuevo = { ...aspecto, ...cambio }
    localStorage.setItem(GUARDADO, JSON.stringify(nuevo))
    setAspecto(nuevo)
    aplicar()
  }]
}
