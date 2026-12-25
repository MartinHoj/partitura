import { useEffect, useRef } from 'react'

const PASO: Record<string, 1 | -1> = {
  PageDown: 1, ArrowRight: 1, ArrowDown: 1, ' ': 1, Enter: 1,
  PageUp: -1, ArrowLeft: -1, ArrowUp: -1,
}

/** Un pedal Bluetooth se presenta como un teclado: según el modelo, manda flechas, página, espacio o Enter. */
export function usePedal(pasar: (paso: 1 | -1) => void) {
  const actual = useRef(pasar)
  actual.current = pasar
  useEffect(() => {
    const alApretar = (e: KeyboardEvent) => {
      const paso = PASO[e.key]
      if (!paso || e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]')) return
      const foco = document.activeElement
      if (foco?.matches('input, select, textarea')) return
      e.preventDefault() // Si no, además mueve el foco o aprieta el último botón tocado.
      if (!e.repeat) actual.current(paso)
    }
    window.addEventListener('keydown', alApretar)
    return () => window.removeEventListener('keydown', alApretar)
  }, [])
}
