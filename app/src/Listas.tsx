import { useEffect, useRef, useState, type FormEvent } from 'react'
import * as datos from './datos'
import type { Lista } from './datos'
import { useSincro } from './sincro'
import { nombrarFecha } from './texto'

const contarObras = (n: number) => (n ? `${n} ${n === 1 ? 'obra' : 'obras'}` : 'Sin obras')

/** La pestaña de la biblioteca con las listas para ensayos y conciertos. */
export function Listas({ alAbrir }: { alAbrir: (id: string) => void }) {
  const [listas, setListas] = useState<{ lista: Lista; obras: number }[]>()
  const [creando, setCreando] = useState(false)
  const [error, setError] = useState<string>()
  const { ultima } = useSincro()

  useEffect(() => {
    let vigente = true
    const leer = async () => Promise.all((await datos.listarListas()).map(async (lista) => ({ lista, obras: (await datos.leerLista(lista.id))?.obras.length ?? 0 })))
    leer().then((l) => vigente && setListas(l), () => vigente && setError('No se pudieron leer las listas.'))
    return () => { vigente = false }
  }, [ultima])

  return (
    <>
      {error && <p role="alert">{error}</p>}
      {listas?.length === 0 && (
        <div className="vacia">
          <p>Todavía no hay listas.</p>
          <p>Una lista junta las obras de un ensayo o un concierto, en orden. Al leer, se pasa de una a la siguiente sin volver acá.</p>
        </div>
      )}
      <ul className="obras">
        {listas?.map(({ lista, obras }) => (
          <li key={lista.id}>
            <button className="obra" onClick={() => alAbrir(lista.id)}>
              <strong>{lista.nombre}</strong>
              <span>{[lista.fecha && nombrarFecha(lista.fecha, datos.hoy()), contarObras(obras)].filter(Boolean).join(' · ')}</span>
            </button>
          </li>
        ))}
      </ul>
      {listas && <div className="fila centrada"><button className={listas.length ? '' : 'principal'} onClick={() => setCreando(true)}>Nueva lista</button></div>}
      {creando && <NuevaLista alCrear={alAbrir} alCerrar={() => setCreando(false)} />}
    </>
  )
}

function NuevaLista({ alCrear, alCerrar }: { alCrear: (id: string) => void; alCerrar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState<string>()

  useEffect(() => {
    if (!dialogo.current!.open) dialogo.current!.showModal()
  }, [])

  function crear(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const nombre = String(f.get('nombre')).trim()
    if (!nombre) return setError('Falta el nombre.')
    datos.crearLista(nombre, String(f.get('fecha')) || undefined).then(
      ({ id }) => { dialogo.current?.close(); alCrear(id) },
      () => setError('No se pudo guardar la lista. Revisá si queda espacio en el dispositivo.'),
    )
  }

  return (
    <dialog ref={dialogo} aria-label="Nueva lista" onClose={alCerrar}>
      <form onSubmit={crear}>
        <label>Nombre<input name="nombre" autoComplete="off" autoFocus placeholder="Concierto de abril" /></label>
        <label>Fecha (opcional)<input name="fecha" type="date" /></label>
        {error && <p role="alert">{error}</p>}
        <div className="fila">
          <span className="espacio" />
          <button type="button" onClick={() => dialogo.current!.close()}>Cancelar</button>
          <button className="principal">Crear</button>
        </div>
      </form>
    </dialog>
  )
}
