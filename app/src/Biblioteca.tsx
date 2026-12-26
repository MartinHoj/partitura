import { useEffect, useRef, useState, type ComponentProps, type FormEvent } from 'react'
import { agregar, importar } from './agregar'
import { Ajustes } from './Ajustes'
import { nombrarPaginas, resumir } from './AvisosDeConversion'
import { Ayuda } from './Ayuda'
import { Compartir } from './Compartir'
import { detener, useConversion } from './conversion'
import { Copias } from './Copias'
import * as datos from './datos'
import { versionesDe, type Obra } from './datos'
import { explicar } from './errores'
import { NOMBRE_VERSION } from './Lector'
import { ObraRecibida } from './ObraRecibida'
import { ObraRepetida } from './ObraRepetida'
import { cuandoNoHayCuadros, type Recibido } from './recibidos'
import { Libres } from './Libres'
import { Listas } from './Listas'
import { LogoAnimado } from './LogoAnimado'
import { sincronizar, useSincro } from './sincro'
import { simplificar } from './texto'

const EJEMPLO = 'ejemplos/himno-a-la-alegria.musicxml'

/** Lo que se ve en lugar de las obras. */
export type Pestana = 'listas' | 'libres'

interface Props {
  pestana?: Pestana
  alCambiar: (pestana?: Pestana) => void
  alAbrir: (id: string) => void
  alAbrirLista: (id: string) => void
  /** Lo que mandó otra app y falta agregar. */
  recibido?: Recibido
  alTomar: () => void
}

export function Biblioteca({ pestana, alCambiar, alAbrir, alAbrirLista, recibido, alTomar }: Props) {
  const [obras, setObras] = useState<Obra[]>()
  const [busqueda, setBusqueda] = useState('')
  const [ocupada, setOcupada] = useState(false)
  const [fallas, setFallas] = useState<string[]>([])
  const [editada, setEditada] = useState<Obra>()
  const [repetida, setRepetida] = useState<ComponentProps<typeof ObraRepetida>>()
  const [llegada, setLlegada] = useState<ComponentProps<typeof ObraRecibida>>()
  const [enCopias, setEnCopias] = useState(false)
  const [enAyuda, setEnAyuda] = useState(false)
  const [enAjustes, setEnAjustes] = useState(false)

  const recargar = () => datos.listarObras().then(setObras, () => setFallas(['No se pudo leer la biblioteca.']))
  const { ultima } = useSincro()
  useEffect(() => void recargar(), [ultima])
  useEffect(() => void sincronizar(), [])

  /** Agrega y abre. Devuelve lo que salió mal. */
  async function sumar(archivos: File[], fallasPrevias: string[] = [], ficha?: Pick<Obra, 'titulo' | 'autor'>): Promise<string[]> {
    setOcupada(true)
    setFallas([])
    // En la web, evita que el navegador borre la biblioteca si falta espacio.
    void navigator.storage?.persist?.()
    const { abrir, errores } = await agregar(archivos, {
      repetida: (obra, unica) => new Promise((alElegir) => setRepetida({ obra, unica, alElegir })),
      recibida: (compartida, cambios) => new Promise((listo) => setLlegada({ compartida, cambios, alElegir: (a) => { setLlegada(undefined); listo(a) } })),
    }, ficha)
    setRepetida(undefined)
    setOcupada(false)
    if (abrir && !fallasPrevias.length) {
      if ('lista' in abrir) alAbrirLista(abrir.lista)
      else alAbrir(abrir.obra)
    } else await recargar().then(sincronizar)
    return [...fallasPrevias, ...errores]
  }

  async function sumarArchivos(archivos: File[], fallasPrevias: string[] = []) {
    alCambiar()
    setFallas(archivos.length ? await sumar(archivos, fallasPrevias) : fallasPrevias)
  }

  // Lo que mandó otra app. Si hay un cuadro abierto, espera a que se cierre.
  useEffect(() => {
    if (!recibido || ocupada) return
    return cuandoNoHayCuadros(() => {
      alTomar()
      void sumarArchivos(recibido.archivos, recibido.fallas)
    })
  }, [recibido, ocupada])

  async function agregarEjemplo() {
    const respuesta = await fetch(EJEMPLO)
    await sumarArchivos([new File([await respuesta.blob()], 'Himno a la alegría.musicxml')])
  }

  const buscado = simplificar(busqueda.trim())
  const visibles = obras?.filter((o) => simplificar(`${o.titulo} ${o.autor}`).includes(buscado))

  return (
    <div className="app">
      <header className="fila">
        <h1>Partitura</h1>
        <button onClick={() => setEnAyuda(true)}>Ayuda</button>
        <button onClick={() => setEnAjustes(true)}>Ajustes</button>
        <button onClick={() => setEnCopias(true)}>Copias</button>
        <label className={`boton principal ${ocupada ? 'ocupado' : ''}`}>
          {ocupada ? 'Agregando…' : 'Agregar'}
          <input
            type="file"
            multiple
            disabled={ocupada}
            onChange={(e) => {
              void sumarArchivos([...(e.target.files ?? [])])
              e.target.value = ''
            }}
          />
        </label>
      </header>
      <div className="biblioteca">
        {fallas.length > 0 && <ul role="alert">{fallas.map((f) => <li key={f}>{f}</li>)}</ul>}
        {(!!obras?.length || pestana) && (
          <div className="fila pestanas" role="group" aria-label="Qué ver">
            <button aria-pressed={!pestana} onClick={() => alCambiar()}>Obras</button>
            <button aria-pressed={pestana === 'listas'} onClick={() => alCambiar('listas')}>Listas</button>
            <button aria-pressed={pestana === 'libres'} onClick={() => alCambiar('libres')}>Partituras libres</button>
          </div>
        )}
        {pestana === 'libres' ? <Libres ocupada={ocupada} alTraer={(archivo, { titulo, autor }) => sumar([archivo], [], { titulo, autor })} /> : pestana ? <Listas alAbrir={alAbrirLista} /> : (
          <>
            {obras?.length === 0 && (
              <div className="vacia primera">
                <LogoAnimado />
                <p>Todavía no hay obras.</p>
                <p>Tocá <b>Agregar</b> para elegir un PDF, fotos de las hojas o una partitura MusicXML (.musicxml o .mxl).</p>
                <p>Si elegís varias fotos juntas, quedan como páginas de una misma obra.</p>
                <div className="fila centrada">
                  <button disabled={ocupada} onClick={() => void agregarEjemplo()}>Probar con un ejemplo</button>
                  <button onClick={() => alCambiar('libres')}>Buscar partituras libres</button>
                </div>
              </div>
            )}
            {obras && (obras.length > 6 || busqueda) && (
              <input type="search" aria-label="Buscar obra" placeholder="Buscar" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
            )}
            {visibles?.length === 0 && busqueda && <p>Ninguna obra coincide con “{busqueda}”.</p>}
            <ul className="obras">
              {visibles?.map((o) => (
                <li key={o.id}>
                  <button className="obra" onClick={() => alAbrir(o.id)}>
                    <strong>{o.titulo}</strong>
                    <Detalle obra={o} />
                  </button>
                  <button aria-label={`Editar ${o.titulo}`} onClick={() => setEditada(o)}>Editar</button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {repetida && <ObraRepetida key={repetida.obra.id} {...repetida} />}
      {llegada && <ObraRecibida key={llegada.compartida.obras[0]!.id} {...llegada} />}
      {enAjustes && <Ajustes alCerrar={() => setEnAjustes(false)} />}
      {enAyuda && <Ayuda alCerrar={() => setEnAyuda(false)} />}
      {enCopias && <Copias hayObras={!!obras?.length} alCerrar={() => { setEnCopias(false); void recargar().then(sincronizar) }} />}
      {editada && <Edicion key={editada.id} obra={editada} alCerrar={() => { setEditada(undefined); void recargar().then(sincronizar) }} />}
    </div>
  )
}

function Detalle({ obra }: { obra: Obra }) {
  const conversion = useConversion(obra.id)
  if (conversion) return <span>{resumir(conversion)}</span>
  return <span>{[obra.autor, versionesDe(obra).map((v) => NOMBRE_VERSION[v]).join(' y ')].filter(Boolean).join(' · ')}</span>
}

/** Las anotaciones y las grabaciones de una obra, para avisar antes de eliminarla. */
async function resumirLoSuyo(id: string): Promise<string> {
  const [marcas, grabaciones] = await Promise.all([datos.leerMarcas(id), datos.listarGrabaciones(id)])
  const contar = (n: number, una: string, varias: string) => (n ? ` y ${n === 1 ? `su ${una}` : `sus ${n} ${varias}`}` : '')
  const partes = contar(marcas.length, 'anotación', 'anotaciones') + contar(grabaciones.length, 'grabación', 'grabaciones')
  return marcas.length && grabaciones.length ? partes.replace(' y ', ', ') : partes
}

function Edicion({ obra, alCerrar }: { obra: Obra; alCerrar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const formulario = useRef<HTMLFormElement>(null)
  const [error, setError] = useState<string>()
  const [ocupada, setOcupada] = useState(false)
  /** Lo que se pierde al eliminarla. */
  const [suyo, setSuyo] = useState<string>()
  const [compartiendo, setCompartiendo] = useState(false)
  const falta = (['pdf', 'digital'] as const).find((v) => !obra.archivos[v])

  useEffect(() => {
    if (!dialogo.current!.open) dialogo.current!.showModal()
    dialogo.current!.focus() // Sin esto el foco va al título y se abre el teclado.
  }, [])

  async function intentar(tarea: () => Promise<void>) {
    setOcupada(true)
    setError(undefined)
    try {
      await tarea()
      dialogo.current?.close()
    } catch (e) {
      setError(explicar(e))
    }
    setOcupada(false)
  }

  async function guardarDatos() {
    const f = new FormData(formulario.current!)
    const titulo = String(f.get('titulo')).trim()
    if (!titulo) throw new Error('Falta el título.')
    await datos.editarObra(obra.id, { titulo, autor: String(f.get('autor')).trim() })
  }

  function guardar(e: FormEvent) {
    e.preventDefault()
    void intentar(guardarDatos)
  }

  const completar = (archivos: File[]) => archivos.length && intentar(async () => {
    const leido = await importar(archivos)
    if (leido.version !== falta) throw new Error(falta === 'pdf' ? 'Ese archivo no es un PDF.' : 'Ese archivo no es una partitura MusicXML.')
    await guardarDatos()
    await datos.agregarVersion(obra.id, leido.version, leido.contenido)
  })

  if (compartiendo) return <Compartir obra={obra} alCerrar={alCerrar} />
  return (
    <dialog ref={dialogo} tabIndex={-1} aria-label={`Editar ${obra.titulo}`} onClose={alCerrar}>
      {suyo === undefined ? (
        <form ref={formulario} onSubmit={guardar}>
          <label>Título<input name="titulo" defaultValue={obra.titulo} autoComplete="off" /></label>
          <label>Autor<input name="autor" defaultValue={obra.autor} autoComplete="off" /></label>
          {falta && (
            <label className="boton">
              {falta === 'pdf' ? 'Agregar el PDF original' : 'Agregar la partitura digital'}
              <input type="file" multiple={falta === 'pdf'} disabled={ocupada} onChange={(e) => { void completar([...(e.target.files ?? [])]); e.target.value = '' }} />
            </label>
          )}
          <button type="button" onClick={() => setCompartiendo(true)}>Compartir o imprimir</button>
          {!!obra.salteadas?.length && <p>En la partitura digital falta {nombrarPaginas(obra.salteadas)}: no se pudo leer. Está en el PDF.</p>}
          {error && <p role="alert">{error}</p>}
          <div className="fila">
            <button type="button" className="peligro" onClick={() => void resumirLoSuyo(obra.id).then(setSuyo)}>Eliminar</button>
            <span className="espacio" />
            <button type="button" onClick={() => dialogo.current!.close()}>Cancelar</button>
            <button className="principal" disabled={ocupada}>Guardar</button>
          </div>
        </form>
      ) : (
        <div className="confirmar">
          <p>¿Eliminar “{obra.titulo}”{suyo}? No se puede deshacer.</p>
          {error && <p role="alert">{error}</p>}
          <div className="fila">
            <span className="espacio" />
            <button type="button" onClick={() => setSuyo(undefined)}>Conservar</button>
            <button type="button" className="peligro" disabled={ocupada} onClick={() => { detener(obra.id); void intentar(() => datos.eliminarObra(obra.id)) }}>Eliminar</button>
          </div>
        </div>
      )}
    </dialog>
  )
}
