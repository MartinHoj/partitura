import { useEffect, useRef, useState } from 'react'

export interface Medidas { ancho: number; alto: number }

/** El lugar que tiene adentro, sin la barra de desplazamiento. Igual que lo que avisa el ResizeObserver de abajo. */
export function medir(e: HTMLElement): Medidas {
  const { width, height } = e.getBoundingClientRect()
  return { ancho: Math.floor(width - (e.offsetWidth - e.clientWidth)), alto: Math.floor(height - (e.offsetHeight - e.clientHeight)) }
}

/** Mide un elemento y espera a que termine de girar o cambiar de tamaño. */
export function useMedidas<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [medidas, setMedidas] = useState<Medidas>()
  useEffect(() => {
    let espera = 0
    let primera = true
    const observador = new ResizeObserver(([e]) => {
      clearTimeout(espera)
      const { width, height } = e!.contentRect
      if (width && height) espera = window.setTimeout(() => setMedidas({ ancho: Math.floor(width), alto: Math.floor(height) }), primera ? 0 : 120)
      primera = false
    })
    observador.observe(ref.current!)
    return () => {
      clearTimeout(espera)
      observador.disconnect()
    }
  }, [])
  return [ref, medidas] as const
}
