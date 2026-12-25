import { useEffect, useRef } from 'react'
import { useAspecto, type Aspecto } from './aspecto'

const TEMAS: [Aspecto['tema'], string][] = [['claro', 'Claro'], ['oscuro', 'Oscuro'], ['auto', 'Automático']]

export function Ajustes({ alCerrar }: { alCerrar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const [{ tema, papelBlanco }, cambiar] = useAspecto()

  useEffect(() => {
    if (!dialogo.current!.open) dialogo.current!.showModal()
    dialogo.current!.focus()
  }, [])

  return (
    <dialog ref={dialogo} tabIndex={-1} aria-label="Ajustes" onClose={alCerrar}>
      <div className="confirmar">
        <section>
          <h2>Aspecto</h2>
          <div className="grupo" role="group" aria-label="Aspecto">
            {TEMAS.map(([t, nombre]) => <button key={t} aria-pressed={tema === t} onClick={() => cambiar({ tema: t })}>{nombre}</button>)}
          </div>
          {tema === 'auto' && <p>Cambia solo, según el tema que tenga la tablet.</p>}
        </section>
        {tema !== 'claro' && (
          <section>
            <h2>Partitura en el tema oscuro</h2>
            <div className="grupo" role="group" aria-label="Partitura en el tema oscuro">
              <button aria-pressed={!papelBlanco} onClick={() => cambiar({ papelBlanco: false })}>Papel oscuro</button>
              <button aria-pressed={papelBlanco} onClick={() => cambiar({ papelBlanco: true })}>Papel blanco</button>
            </div>
          </section>
        )}
        <div className="fila">
          <span className="espacio" />
          <button onClick={() => dialogo.current!.close()}>Cerrar</button>
        </div>
      </div>
    </dialog>
  )
}
