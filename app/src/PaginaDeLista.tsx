import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { soltarAdelanto } from './adelanto'
import { Ayuda } from './Ayuda'
import { Compartir } from './Compartir'
import * as datos from './datos'
import type { Lista, Obra } from './datos'
import { useSincro } from './sincro'
import { nombrarFecha, simplificar } from './texto'

interface Props {
  id: string
  /** La última obra que se leyó de esta lista: se la deja a la vista. */
  venia?: string
  alAbrir: (obra: string) => void
  alVolver: () => void
}

/** Una lista: sus obras en orden, para leerlas de corrido. */
export function PaginaDeLista({ id, venia, alAbrir, alVolver }: Props) {
  const [leida, setLeida] = useState<{ lista: Lista; obras: (Obra | string)[] }>()
  const [error, setError] = useState<string>()
  const [editando, setEditando] = useState(false)
  const [sumando, setSumando] = useState(false)
  const [eliminando, setEliminando] = useState(false)
  const [compartiendo, setCompartiendo] = useState(false)
  const [enAyuda, setEnAyuda] = useState(false)
  const actual = useRef<HTMLButtonElement>(null)
  const { ultima } = useSincro()

  const recargar = () => datos.leerLista(id).then((l) => {
    setLeida(l)
    if (!l) setError('Esta lista ya no existe.')
  }, () => setError('No se pudo leer la lista.'))
  useEffect(() => void recargar(), [id, ultima])
  useEffect(soltarAdelanto, [])
  const lista = !!leida
  useLayoutEffect(() => actual.current?.scrollIntoView({ block: 'center' }), [lista])

  const cambiar = (cambio: Parameters<typeof datos.editarLista>[1]) =>
    datos.editarLista(id, cambio).then(recargar, () => setError('No se pudo guardar el cambio. Revisá si queda espacio en el dispositivo.'))

  /** Cambia una obra de lugar con la que se ve al lado. Entre las dos puede haber una eliminada. */
  const mover = (obra: string, vecina: string) => cambiar(({ obras }) => ({ obras: obras.map((o) => (o === obra ? vecina : o === vecina ? obra : o)) }))
  const obras = leida?.obras ?? []
  const presentes = obras.filter((o) => typeof o !== 'string')
  const idDe = (o: Obra | string) => (typeof o === 'string' ? o : o.id)

  return (
    <div className="app">
      <header className="fila">
        <button aria-label="Volver a la biblioteca" onClick={alVolver}>←</button>
        <h1>{leida?.lista.nombre}</h1>
        {leida && !editando && (
          <>
            <button onClick={() => setEnAyuda(true)}>Ayuda</button>
            <button onClick={() => setEditando(true)}>Editar</button>
            <button className="principal" onClick={() => setSumando(true)}>Agregar obras</button>
          </>
        )}
        {editando && <button className="principal" data-atras onClick={() => { setEditando(false); setEliminando(false) }}>Listo</button>}
      </header>
      <div className="biblioteca">
        {error && <p role="alert">{error}</p>}
        {leida && editando && (
          <div className="datosDeLista">
            <label>Nombre<input
              defaultValue={leida.lista.nombre}
              autoComplete="off"
              onBlur={(e) => {
                const nombre = e.target.value.trim()
                if (!nombre) e.target.value = leida.lista.nombre
                else if (nombre !== leida.lista.nombre) void cambiar(() => ({ nombre }))
              }}
            /></label>
            <label>Fecha<input type="date" defaultValue={leida.lista.fecha} onChange={(e) => { const fecha = e.target.value || undefined; void cambiar(() => ({ fecha })) }} /></label>
          </div>
        )}
        {leida && !editando && leida.lista.fecha && <p className="tenue">{nombrarFecha(leida.lista.fecha, datos.hoy())}</p>}
        {leida && !obras.length && (
          <div className="vacia">
            <p>Esta lista está vacía.</p>
            {!editando && <p>Tocá <b>Agregar obras</b> y marcalas en el orden en que se cantan.</p>}
          </div>
        )}
        <ol className="obras">
          {obras.map((o, i) => {
            const falta = typeof o === 'string'
            const titulo = falta ? 'Una obra que falta' : o.titulo
            const renglon = (
              <>
                <b>{i + 1}</b>
                <strong>{titulo}</strong>
                <span>{falta ? 'Todavía no llegó desde tu otro dispositivo' : o.autor}</span>
              </>
            )
            return (
              <li key={idDe(o)}>
                {editando ? <div className="boton obra numerada">{renglon}</div> : (
                  <button
                    ref={idDe(o) === venia ? actual : undefined}
                    className="obra numerada"
                    aria-current={idDe(o) === venia || undefined}
                    disabled={falta}
                    onClick={() => alAbrir(idDe(o))}
                  >{renglon}</button>
                )}
                {editando && (
                  <>
                    <button aria-label={`Subir ${titulo}`} disabled={i === 0} onClick={() => void mover(idDe(o), idDe(obras[i - 1]!))}>↑</button>
                    <button aria-label={`Bajar ${titulo}`} disabled={i === obras.length - 1} onClick={() => void mover(idDe(o), idDe(obras[i + 1]!))}>↓</button>
                    <button aria-label={`Sacar ${titulo} de la lista`} onClick={() => void cambiar((l) => ({ obras: l.obras.filter((x) => x !== idDe(o)) }))}>Sacar</button>
                  </>
                )}
              </li>
            )
          })}
        </ol>
        {editando && (eliminando ? (
          <div className="confirmar">
            <p>¿Eliminar la lista “{leida?.lista.nombre}”? Las obras quedan en la biblioteca.</p>
            <div className="fila">
              <span className="espacio" />
              <button onClick={() => setEliminando(false)}>Conservar</button>
              <button className="peligro" onClick={() => void datos.eliminarLista(id).then(alVolver, () => setError('No se pudo eliminar la lista.'))}>Eliminar</button>
            </div>
          </div>
        ) : (
          <div className="fila">
            <button className="peligro" onClick={() => setEliminando(true)}>Eliminar la lista</button>
            <span className="espacio" />
            <button disabled={!presentes.length} onClick={() => setCompartiendo(true)}>Compartir la lista</button>
          </div>
        ))}
      </div>
      {enAyuda && <Ayuda tema="listas" alCerrar={() => setEnAyuda(false)} />}
      {compartiendo && <Compartir lista={{ lista: leida!.lista, obras: presentes }} alCerrar={() => setCompartiendo(false)} />}
      {sumando && (
        <SumarObras
          ya={leida!.lista.obras}
          alCerrar={() => setSumando(false)}
          alSumar={(nuevas) => void cambiar((l) => ({ obras: [...l.obras.filter((o) => !nuevas.includes(o)), ...nuevas] }))}
        />
      )}
    </div>
  )
}

/** Elige varias obras. Entran en el orden en que se marcan. */
function SumarObras({ ya, alSumar, alCerrar }: { ya: string[]; alSumar: (ids: string[]) => void; alCerrar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const [obras, setObras] = useState<Obra[]>()
  const [elegidas, setElegidas] = useState<string[]>([])
  const [busqueda, setBusqueda] = useState('')

  useEffect(() => {
    if (!dialogo.current!.open) dialogo.current!.showModal()
    dialogo.current!.focus()
    datos.listarObras().then((os) => setObras(os.filter((o) => !ya.includes(o.id)).sort((a, b) => a.titulo.localeCompare(b.titulo, 'es'))), () => setObras([]))
  }, [])

  const buscado = simplificar(busqueda.trim())
  const visibles = obras?.filter((o) => simplificar(`${o.titulo} ${o.autor}`).includes(buscado))
  const alternar = (id: string) => setElegidas((es) => (es.includes(id) ? es.filter((e) => e !== id) : [...es, id]))

  return (
    <dialog ref={dialogo} tabIndex={-1} className="elegirObras" aria-label="Agregar obras a la lista" onClose={alCerrar}>
      {obras && obras.length > 6 && <input type="search" aria-label="Buscar obra" placeholder="Buscar" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />}
      {obras?.length === 0 && <p>{ya.length ? 'Ya están todas las obras de la biblioteca.' : 'Todavía no hay obras en la biblioteca.'}</p>}
      {visibles?.length === 0 && busqueda && <p>Ninguna obra coincide con “{busqueda}”.</p>}
      <ul className="obras">
        {visibles?.map((o) => {
          const orden = elegidas.indexOf(o.id)
          return (
            <li key={o.id}>
              <button className="obra numerada" aria-pressed={orden >= 0} onClick={() => alternar(o.id)}>
                <b>{orden >= 0 && orden + 1}</b>
                <strong>{o.titulo}</strong>
                <span>{o.autor}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <div className="fila">
        <span className="espacio" />
        <button onClick={() => dialogo.current!.close()}>Cancelar</button>
        <button className="principal" disabled={!elegidas.length} onClick={() => { alSumar(elegidas); dialogo.current!.close() }}>Agregar{elegidas.length > 0 && ` (${elegidas.length})`}</button>
      </div>
    </dialog>
  )
}
