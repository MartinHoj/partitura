import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Ajustes } from './Ajustes'
import { nombrarPaginas, resumir } from './AvisosDeConversion'
import { Ayuda } from './Ayuda'
import { detener, useConversion } from './conversion'
import { Copias } from './Copias'
import * as datos from './datos'
import { versionesDe, type Obra } from './datos'
import { explicar } from './errores'
import { agrupar, esFoto, fotosAPdf, tituloDeFotos } from './fotos'
import { interpretar, type Importado } from './importar'
import { NOMBRE_VERSION } from './Lector'
import { abrir } from './motor'
import { abrirPdf } from './pdf'
import { sincronizar, useSincro } from './sincro'

const EJEMPLO = 'ejemplos/himno-a-la-alegria.musicxml'

async function leer(archivos: File[]): Promise<Importado> {
  const [archivo] = archivos as [File]
  if (await esFoto(archivo)) return { titulo: tituloDeFotos(archivo.name), autor: '', version: 'pdf', contenido: await fotosAPdf(archivos) }
  return interpretar(archivo.name, new Uint8Array(await archivo.arrayBuffer()))
}

/** Lee un archivo, o varias fotos de una misma obra, y comprueba que se pueda mostrar antes de guardarlo. */
async function importar(archivos: File[]): Promise<Importado> {
  const leido = await leer(archivos)
  if (typeof leido.contenido === 'string') await abrir(leido.contenido, { ancho: 800, alto: 1200, tamano: 45, semitonos: 0 }, '')
  else (await abrirPdf(leido.contenido)).cerrar()
  return leido
}

const simplificar = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function Biblioteca({ alAbrir }: { alAbrir: (id: string) => void }) {
  const [obras, setObras] = useState<Obra[]>()
  const [busqueda, setBusqueda] = useState('')
  const [ocupada, setOcupada] = useState(false)
  const [fallas, setFallas] = useState<string[]>([])
  const [editada, setEditada] = useState<Obra>()
  const [enCopias, setEnCopias] = useState(false)
  const [enAyuda, setEnAyuda] = useState(false)
  const [enAjustes, setEnAjustes] = useState(false)

  const recargar = () => datos.listarObras().then(setObras, () => setFallas(['No se pudo leer la biblioteca.']))
  const { ultima } = useSincro()
  useEffect(() => void recargar(), [ultima])
  useEffect(() => void sincronizar(), [])

  async function agregar(archivos: File[]) {
    if (!archivos.length) return
    setOcupada(true)
    setFallas([])
    // En la web, evita que el navegador borre la biblioteca si falta espacio.
    void navigator.storage?.persist?.()
    const nuevas: Obra[] = []
    const errores: string[] = []
    const grupos = await agrupar(archivos)
    for (const grupo of grupos) {
      try {
        nuevas.push(await datos.crearObra(await importar(grupo)))
      } catch (e) {
        errores.push(`${grupo[0]!.name}: ${explicar(e)}`)
      }
    }
    setOcupada(false)
    setFallas(errores)
    if (grupos.length === 1 && nuevas[0]) alAbrir(nuevas[0].id)
    else await recargar().then(sincronizar)
  }

  async function agregarEjemplo() {
    const respuesta = await fetch(EJEMPLO)
    await agregar([new File([await respuesta.blob()], 'Himno a la alegría.musicxml')])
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
              void agregar([...(e.target.files ?? [])])
              e.target.value = ''
            }}
          />
        </label>
      </header>
      <div className="biblioteca">
        {fallas.length > 0 && <ul role="alert">{fallas.map((f) => <li key={f}>{f}</li>)}</ul>}
        {obras?.length === 0 && (
          <div className="vacia">
            <p>Todavía no hay obras.</p>
            <p>Tocá <b>Agregar</b> para elegir un PDF, fotos de las hojas o una partitura MusicXML (.musicxml o .mxl).</p>
            <p>Si elegís varias fotos juntas, quedan como páginas de una misma obra.</p>
            <button disabled={ocupada} onClick={() => void agregarEjemplo()}>Probar con un ejemplo</button>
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
      </div>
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

function Edicion({ obra, alCerrar }: { obra: Obra; alCerrar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const formulario = useRef<HTMLFormElement>(null)
  const [error, setError] = useState<string>()
  const [ocupada, setOcupada] = useState(false)
  const [marcas, setMarcas] = useState<number>()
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

  return (
    <dialog ref={dialogo} tabIndex={-1} aria-label={`Editar ${obra.titulo}`} onClose={alCerrar}>
      {marcas === undefined ? (
        <form ref={formulario} onSubmit={guardar}>
          <label>Título<input name="titulo" defaultValue={obra.titulo} autoComplete="off" /></label>
          <label>Autor<input name="autor" defaultValue={obra.autor} autoComplete="off" /></label>
          {falta && (
            <label className="boton">
              {falta === 'pdf' ? 'Agregar el PDF original' : 'Agregar la partitura digital'}
              <input type="file" multiple={falta === 'pdf'} disabled={ocupada} onChange={(e) => { void completar([...(e.target.files ?? [])]); e.target.value = '' }} />
            </label>
          )}
          {!!obra.salteadas?.length && <p>En la partitura digital falta {nombrarPaginas(obra.salteadas)}: no se pudo leer. Está en el PDF.</p>}
          {error && <p role="alert">{error}</p>}
          <div className="fila">
            <button type="button" className="peligro" onClick={() => void datos.leerMarcas(obra.id).then((m) => setMarcas(m.length))}>Eliminar</button>
            <span className="espacio" />
            <button type="button" onClick={() => dialogo.current!.close()}>Cancelar</button>
            <button className="principal" disabled={ocupada}>Guardar</button>
          </div>
        </form>
      ) : (
        <div className="confirmar">
          <p>¿Eliminar “{obra.titulo}”{marcas > 0 && ` y ${marcas === 1 ? 'su anotación' : `sus ${marcas} anotaciones`}`}? No se puede deshacer.</p>
          {error && <p role="alert">{error}</p>}
          <div className="fila">
            <span className="espacio" />
            <button type="button" onClick={() => setMarcas(undefined)}>Conservar</button>
            <button type="button" className="peligro" disabled={ocupada} onClick={() => { detener(obra.id); void intentar(() => datos.eliminarObra(obra.id)) }}>Eliminar</button>
          </div>
        </div>
      )}
    </dialog>
  )
}
