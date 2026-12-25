import { useEffect, useRef, useState } from 'react'

export interface Medidas { ancho: number; alto: number }

/** Mide un elemento y espera a que termine de girar o cambiar de tamaño. */
export function useMedidas<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [medidas, setMedidas] = useState<Medidas>()
  useEffect(() => {
    let espera = 0
    const observador = new ResizeObserver(([e]) => {
      clearTimeout(espera)
      const { width, height } = e!.contentRect
      if (width && height) espera = window.setTimeout(() => setMedidas({ ancho: Math.floor(width), alto: Math.floor(height) }), 120)
    })
    observador.observe(ref.current!)
    return () => {
      clearTimeout(espera)
      observador.disconnect()
    }
  }, [])
  return [ref, medidas] as const
}
