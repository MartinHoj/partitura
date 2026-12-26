import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react'
import { COLORES, FONDOS, useAspecto, type Aspecto } from './aspecto'

/** Escrito así, y no con EN_LA_WEB, para que no entre en la versión de Android. */
const EnLaWeb = import.meta.env.MODE === 'web' ? lazy(() => import('./EnLaWeb').then((m) => ({ default: m.EnLaWeb }))) : undefined

const claves = <T extends object>(o: T) => Object.keys(o) as (keyof T)[]

export function Ajustes({ alCerrar }: { alCerrar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const [{ tema, color, papelBlanco, sinNota, mediaPagina }, cambiar] = useAspecto()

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
          {tema === 'auto' && <p>Claro u oscuro, según el tema que tenga tu dispositivo.</p>}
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
        <section>
          <h2>Pasar de página</h2>
          <div className="opciones" role="group" aria-label="Pasar de página">
            {opcion({ mediaPagina: false }, !mediaPagina, 'Entera')}
            {opcion({ mediaPagina: true }, !!mediaPagina, 'De a media')}
          </div>
          {mediaPagina && <p>Primero cambia la mitad de arriba. Con otro toque, la de abajo.</p>}
        </section>
        <section>
          <h2>Botón para dar la nota</h2>
          <div className="opciones" role="group" aria-label="Botón para dar la nota">
            {opcion({ sinNota: false }, !sinNota, 'A la vista')}
            {opcion({ sinNota: true }, !!sinNota, 'Oculto')}
          </div>
        </section>
        {EnLaWeb && <Suspense><EnLaWeb /></Suspense>}
        <div className="fila">
          <span className="espacio" />
          <button onClick={() => dialogo.current!.close()}>Cerrar</button>
        </div>
      </div>
    </dialog>
  )
}
