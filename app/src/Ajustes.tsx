import { useEffect, useRef, type ReactNode } from 'react'
import { COLORES, FONDOS, useAspecto, type Aspecto } from './aspecto'

const claves = <T extends object>(o: T) => Object.keys(o) as (keyof T)[]

export function Ajustes({ alCerrar }: { alCerrar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const [{ tema, color, papelBlanco }, cambiar] = useAspecto()

  useEffect(() => {
    if (!dialogo.current!.open) dialogo.current!.showModal()
    dialogo.current!.focus()
  }, [])

  const opcion = (cambio: Partial<Aspecto>, elegida: boolean, nombre: string, muestra?: ReactNode) => (
    <button key={nombre} aria-pressed={elegida} onClick={() => cambiar(cambio)}>{muestra}{nombre}</button>
  )

  return (
    <dialog ref={dialogo} tabIndex={-1} aria-label="Ajustes" onClose={alCerrar}>
      <div className="confirmar">
        <section>
          <h2>Fondo</h2>
          <div className="opciones" role="group" aria-label="Fondo">
            {claves(FONDOS).map((f) => opcion({ tema: f }, tema === f, FONDOS[f], <i className="muestra" data-fondo={f} />))}
            {opcion({ tema: 'auto' }, tema === 'auto', 'Automático', <i className="muestra auto" />)}
          </div>
          {tema === 'auto' && <p>Claro u oscuro, según el tema que tenga la tablet.</p>}
        </section>
        <section>
          <h2>Color</h2>
          <div className="opciones" role="group" aria-label="Color">
            {claves(COLORES).map((c) => opcion({ color: c }, color === c, COLORES[c], <i className="muestra" data-color={c} />))}
          </div>
        </section>
        {tema !== 'claro' && (
          <section>
            <h2>Partitura</h2>
            <div className="opciones" role="group" aria-label="Partitura">
              {opcion({ papelBlanco: false }, !papelBlanco, 'Igual que el fondo')}
              {opcion({ papelBlanco: true }, papelBlanco, 'Papel blanco')}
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
