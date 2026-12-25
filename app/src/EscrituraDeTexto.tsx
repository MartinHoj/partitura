import { useEffect, useRef } from 'react'

/** Pide el texto de una anotación. Cerrarlo sin tocar Listo deja todo como estaba. */
export function EscrituraDeTexto({ inicial, alCerrar }: { inicial: string; alCerrar: (texto: string) => void }) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const texto = useRef(inicial)

  useEffect(() => {
    if (!dialogo.current!.open) dialogo.current!.showModal()
    const campo = dialogo.current!.querySelector('input')!
    campo.focus()
    campo.setSelectionRange(campo.value.length, campo.value.length)
  }, [])

  return (
    <dialog ref={dialogo} aria-label="Texto" onClose={() => alCerrar(texto.current)}>
      <form onSubmit={(e) => {
        e.preventDefault()
        texto.current = String(new FormData(e.currentTarget).get('texto')).trim()
        dialogo.current!.close()
      }}>
        <label>Texto<input name="texto" defaultValue={inicial} maxLength={120} autoComplete="off" /></label>
        <div className="fila">
          <span className="espacio" />
          <button type="button" onClick={() => dialogo.current!.close()}>Cancelar</button>
          <button className="principal">Listo</button>
        </div>
      </form>
    </dialog>
  )
}
