import { useEffect, useRef } from 'react'
import type { Eleccion } from './agregar'
import type { Obra } from './datos'

/** El archivo que se quiere agregar ya está en una obra. */
export function ObraRepetida({ obra, unica, que = 'este archivo', alElegir }: { obra: Obra; unica: boolean; que?: string; alElegir: (e: Eleccion) => void }) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const eleccion = useRef<Eleccion>('nada')

  useEffect(() => {
    if (!dialogo.current!.open) dialogo.current!.showModal()
    dialogo.current!.focus()
  }, [])

  function elegir(e: Eleccion) {
    eleccion.current = e
    dialogo.current!.close()
  }

  return (
    <dialog ref={dialogo} tabIndex={-1} aria-label="Ya tenés esta obra" onClose={() => alElegir(eleccion.current)}>
      <div className="confirmar">
        <p>Ya tenés {que} en “{obra.titulo}”.</p>
        <div className="fila">
          <span className="espacio" />
          <button onClick={() => elegir('otra')}>Agregar otra</button>
          <button className="principal" onClick={() => elegir('la que tengo')}>{unica ? 'Abrir la que tengo' : 'Dejar la que tengo'}</button>
        </div>
      </div>
    </dialog>
  )
}
