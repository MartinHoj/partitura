import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core'
import { useState } from 'react'

export interface Aspecto {
  /** `auto` sigue el tema de la tablet. */
  tema: 'claro' | 'oscuro' | 'auto'
  /** Con el tema oscuro, deja la partitura en papel blanco. */
  papelBlanco: boolean
}

/** Es de cada dispositivo: no viaja con las obras. */
const GUARDADO = 'aspecto'
const INICIAL: Aspecto = { tema: 'claro', papelBlanco: false }

const leer = (): Aspecto => ({ ...INICIAL, ...(JSON.parse(localStorage.getItem(GUARDADO) ?? '{}') as Partial<Aspecto>) })

export function resolver({ tema, papelBlanco }: Aspecto, tabletOscura: boolean): { app: boolean; hoja: boolean } {
  const app = tema === 'oscuro' || (tema === 'auto' && tabletOscura)
  return { app, hoja: app && !papelBlanco }
}

function aplicar() {
  const oscura = resolver(leer(), matchMedia('(prefers-color-scheme: dark)').matches)
  const raiz = document.documentElement
  raiz.toggleAttribute('data-oscura', oscura.app)
  raiz.toggleAttribute('data-hoja-oscura', oscura.hoja)
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = getComputedStyle(raiz).getPropertyValue('--fondo')
  // La hora y la batería se dibujan sobre el fondo de la app.
  if (Capacitor.isNativePlatform()) void SystemBars.setStyle({ style: oscura.app ? SystemBarsStyle.Dark : SystemBarsStyle.Light })
}

/** Pone el tema guardado y sigue los cambios de la tablet. */
export function iniciarAspecto() {
  aplicar()
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', aplicar)
}

export function useAspecto(): [Aspecto, (cambio: Partial<Aspecto>) => void] {
  const [aspecto, setAspecto] = useState(leer)
  return [aspecto, (cambio) => {
    const nuevo = { ...aspecto, ...cambio }
    localStorage.setItem(GUARDADO, JSON.stringify(nuevo))
    setAspecto(nuevo)
    aplicar()
  }]
}
