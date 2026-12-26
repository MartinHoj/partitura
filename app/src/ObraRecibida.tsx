import { useEffect, useRef, useState } from 'react'
import { traeAlgo, type Cambio, type Compartida } from './compartida'
import type { Version } from './datos'

export interface Aceptada { conMarcas: boolean; reemplazar: boolean }

interface Props {
  compartida: Compartida
  cambios: Cambio[]
  /** Sin nada: no se agrega. */
  alElegir: (a?: Aceptada) => void
}

const contar = (n: number, una: string, varias: string) => (n === 1 ? una : `${n} ${varias}`)
const NOMBRES: Record<Version, string> = { pdf: 'el PDF', digital: 'la partitura digital' }
const unir = (cosas: string[]) => cosas.length < 2 ? cosas.join('') : `${cosas.slice(0, -1).join(', ')} y ${cosas.at(-1)}`

/** Lo que mandó otra persona, antes de agregarlo. */
export function ObraRecibida({ compartida: { lista }, cambios, alElegir }: Props) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const eleccion = useRef<Aceptada>(undefined)
  const [conMarcas, setConMarcas] = useState(true)
  const [reemplazar, setReemplazar] = useState(false)
  const unica = lista ? undefined : cambios[0]!
  const marcas = cambios.reduce((n, c) => n + c.marcas.length, 0)
  const nuevas = cambios.filter((c) => !c.mia).length
  const dudosas = cambios.filter((c) => c.dudosa).length
  const algo = !!lista || cambios.some(traeAlgo)

  useEffect(() => {
    if (!dialogo.current!.open) dialogo.current!.showModal()
    dialogo.current!.focus()
  }, [])

  function elegir(a?: Aceptada) {
    eleccion.current = a
    dialogo.current!.close()
  }

  const titulo = lista ? lista.nombre : unica!.mia?.titulo ?? unica!.llega.titulo
  return (
    <dialog ref={dialogo} tabIndex={-1} aria-label={`Te mandaron ${titulo}`} onClose={() => alElegir(eleccion.current)}>
      <div className="confirmar">
        <h2>{titulo}</h2>
        {unica && !unica.mia && <p>{unica.llega.autor && <>{unica.llega.autor}.<br /></>}Te mandaron esta obra, con {unir(unica.versiones.map((v) => NOMBRES[v]))}.</p>}
        {unica?.mia && (
          <p>Ya tenés esta obra. {!algo ? 'No trae nada nuevo.' : (
            <>{unica.versiones.length > 0 && `Llega ${unir(unica.versiones.map((v) => (unica.mia!.archivos[v] ? 'una partitura digital más nueva' : NOMBRES[v])))}. `}Tu tono y tus anotaciones no cambian.</>
          )}</p>
        )}
        {lista && <p>Te mandaron una lista con {contar(cambios.length, 'una obra', 'obras')}. {nuevas === cambios.length ? '' : nuevas ? `Ya tenés ${cambios.length - nuevas}: tu tono y tus anotaciones no cambian.` : 'Ya las tenés todas: tu tono y tus anotaciones no cambian.'}</p>}
        {marcas > 0 && (
          <>
            <p>Trae {contar(marcas, 'una anotación', 'anotaciones')}{cambios.some((c) => c.mia) && ' que no tenés'}.</p>
            <div className="opciones" role="group" aria-label="Anotaciones">
              <button aria-pressed={conMarcas} onClick={() => setConMarcas(true)}>Con anotaciones</button>
              <button aria-pressed={!conMarcas} onClick={() => setConMarcas(false)}>Sin anotaciones</button>
            </div>
          </>
        )}
        {dudosas > 0 && (
          <>
            <p>{unica ? 'La partitura digital que llega es distinta de la tuya, que se convirtió o se corrigió en este dispositivo.' : `En ${contar(dudosas, 'una obra', 'obras')}, la partitura digital que llega es distinta de la tuya, que se convirtió o se corrigió en este dispositivo.`}</p>
            <div className="opciones" role="group" aria-label="Partitura digital">
              <button aria-pressed={!reemplazar} onClick={() => setReemplazar(false)}>Dejar la mía</button>
              <button aria-pressed={reemplazar} onClick={() => setReemplazar(true)}>Usar la que llega</button>
            </div>
          </>
        )}
        <div className="fila">
          <span className="espacio" />
          <button onClick={() => elegir()}>{algo ? 'Cancelar' : 'Cerrar'}</button>
          <button className="principal" onClick={() => elegir({ conMarcas, reemplazar })}>{algo ? 'Agregar' : 'Abrir'}</button>
        </div>
      </div>
    </dialog>
  )
}
