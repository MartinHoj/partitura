import { useEffect, useRef } from 'react'

/** Abre el cuadro al aparecer. El foco va al cuadro entero, para que ningún botón quede marcado. */
export function useDialogo() {
  const dialogo = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!dialogo.current!.open) dialogo.current!.showModal()
    dialogo.current!.focus()
  }, [])
  return dialogo
}
