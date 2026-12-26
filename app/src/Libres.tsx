import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { buscar, contarIdiomas, contarPorAutor, leerCatalogo, nombrarIdioma, OTROS, traer, type Catalogo, type Filtro, type Libre } from './catalogo'
import { EN_LA_WEB } from './web'

const TANDA = 60
const ESPERA_MS = 30_000

/** Al volver de una obra recién agregada, la búsqueda sigue donde estaba: con el mismo filtro y a la altura de esa canción. */
let ultimo: { filtro: Filtro; cuantas: number; ruta?: string } = { filtro: { texto: '' }, cuantas: TANDA }

const contar = (n: number) => `${n.toLocaleString('es-AR')} ${n === 1 ? 'canción' : 'canciones'}`

interface Props {
  ocupada: boolean
  /** Suma a la biblioteca la que se trajo y la abre. Devuelve lo que salió mal. */
  alTraer: (archivo: File, cancion: Libre) => Promise<string[]>
}

/** La pestaña de la biblioteca con las canciones sin derechos de autor. */
export function Libres({ ocupada, alTraer }: Props) {
  const [catalogo, setCatalogo] = useState<Catalogo>()
  const [sinCatalogo, setSinCatalogo] = useState(false)
  const [filtro, setFiltro] = useState(ultimo.filtro)
  const [cuantas, setCuantas] = useState(ultimo.cuantas)
  const [trayendo, setTrayendo] = useState<string>()
  const [falla, setFalla] = useState<{ ruta: string; texto: string }>()
  const corte = useRef<AbortController>(undefined)
  const todo = useRef<HTMLDivElement>(null)
  /** Lo que tiene que quedar a la vista cuando cambie la lista: un autor o una canción. Vacío, el principio. */
  const mostrar = useRef(ultimo.ruta)

  useEffect(() => {
    leerCatalogo().then(setCatalogo, () => setSinCatalogo(true))
    // Quien se fue a otra parte ya no la espera.
    return () => corte.current?.abort()
  }, [])

  const { texto, autor, idioma, varias } = filtro
  const cambiar = (cambio: Partial<Filtro>) => {
    ultimo = { filtro: { ...filtro, ...cambio }, cuantas: TANDA }
    setFiltro(ultimo.filtro)
    setCuantas(TANDA)
    setFalla(undefined)
  }
  const verMas = () => {
    ultimo.cuantas += TANDA
    setCuantas(ultimo.cuantas)
  }
  const canciones = catalogo?.canciones
  const idiomas = useMemo(() => contarIdiomas(canciones ?? []), [canciones])
  const halladas = useMemo(() => buscar(canciones ?? [], filtro), [canciones, filtro])
  const porAutor = !texto.trim() && !autor
  const autores = useMemo(() => (porAutor ? contarPorAutor(halladas) : []), [porAutor, halladas])

  useLayoutEffect(() => {
    if (!catalogo) return
    const buscado = mostrar.current
    mostrar.current = undefined
    const boton = buscado && [...todo.current!.querySelectorAll<HTMLElement>('[data-cual]')].find((b) => b.dataset.cual === buscado)
    if (boton) boton.scrollIntoView({ block: 'center' })
    else todo.current!.closest('.biblioteca')?.scrollTo(0, 0)
  }, [catalogo, autor])

  async function elegir(cancion: Libre) {
    const { ruta } = cancion
    ultimo.ruta = ruta
    setTrayendo(ruta)
    setFalla(undefined)
    const propio = corte.current = new AbortController()
    const reloj = setTimeout(() => propio.abort(), ESPERA_MS)
    try {
      const archivo = await traer(catalogo!.origen, cancion, propio.signal)
      const errores = await alTraer(archivo, cancion)
      if (errores.length) setFalla({ ruta, texto: errores.join(' ') })
    } catch (e) {
      setFalla({ ruta, texto: (e as Error).message })
    }
    clearTimeout(reloj)
    setTrayendo(undefined)
  }

  if (sinCatalogo) return <p role="alert">No se pudo leer el catálogo. Cerrá la app y volvé a abrirla.</p>
  if (!catalogo) return null
  return (
    <div className="libres" ref={todo}>
      <form className="filtros" onSubmit={(e) => { e.preventDefault(); (document.activeElement as HTMLElement).blur() }}>
        <input type="search" enterKeyHint="search" autoComplete="off" spellCheck={false} aria-label="Buscar partituras libres" placeholder="Título, autor o ciclo" value={texto} onChange={(e) => cambiar({ texto: e.target.value })} />
        {autor && <button type="button" data-atras aria-label={`Quitar ${autor}`} onClick={() => { mostrar.current = autor; cambiar({ autor: undefined }) }}>{autor} ✕</button>}
        <select aria-label="Idioma" value={idioma ?? ''} onChange={(e) => cambiar({ idioma: e.target.value || undefined })}>
          <option value="">Todos los idiomas</option>
          {idiomas.map((i) => <option key={i} value={i}>{`En ${nombrarIdioma(i)}`}</option>)}
        </select>
        <button type="button" aria-pressed={!!varias} onClick={() => cambiar({ varias: !varias || undefined })}>Varias voces</button>
      </form>
      <p role="status" className="tenue">{halladas.length ? contar(halladas.length) : 'Ninguna canción coincide.'}</p>
      {porAutor ? (
        <ul className="obras autores">
          {autores.map((a) => (
            <li key={a.autor}>
              <button className="obra" data-cual={a.autor} onClick={() => cambiar({ autor: a.autor })}><strong>{a.orden}</strong><span>{contar(a.cuantas)}</span></button>
            </li>
          ))}
        </ul>
      ) : !!halladas.length && (
        <ul className="obras">
          {halladas.slice(0, cuantas).map((c) => (
            <li key={c.ruta}>
              <button className="obra" data-cual={c.ruta} disabled={ocupada || !!trayendo} onClick={() => void elegir(c)}>
                <strong>{c.titulo}</strong>
                <span>{trayendo === c.ruta ? 'Agregando…' : describir(c, !autor)}</span>
              </button>
              {falla?.ruta === c.ruta && <p role="alert">{falla.texto}</p>}
            </li>
          ))}
        </ul>
      )}
      {!porAutor && halladas.length > cuantas && <div className="fila centrada"><button onClick={verMas}>Ver más</button></div>}
      <Otros texto={[texto.trim(), autor].filter(Boolean).join(' ')} />
      <p className="tenue">
        Las canciones son de <a href="https://github.com/OpenScore/Lieder" target="_blank" rel="noreferrer">OpenScore Lieder</a>: las copiaron voluntarios y se pueden usar sin pedir permiso. Para agregar una hace falta internet.
      </p>
    </div>
  )
}

const describir = ({ autor, ciclo, letra, idiomas, voces }: Libre, conAutor: boolean) =>
  [conAutor && autor, ciclo, letra && `letra: ${letra}`, idiomas.map(nombrarIdioma).join(' y '), voces].filter(Boolean).join(' · ')

function Otros({ texto }: { texto: string }) {
  return (
    <section className="otros">
      <h2>¿No está acá?</h2>
      <p>Buscá{texto && <> “{texto}”</>} en otros catálogos. Se abren en el navegador.</p>
      <div className="fila">
        {OTROS.map((o) => (
          <a key={o.nombre} className="boton" href={o.buscarEn(texto)} target="_blank" rel="noreferrer"><span><b>{o.nombre}</b>: {o.que}</span></a>
        ))}
      </div>
      <p>{EN_LA_WEB ? 'Bajá el PDF y sumalo con Agregar.' : 'Bajá el PDF y abrilo o compartilo con Partitura.'} Antes de usar una partitura, fijate en la página qué permite.</p>
    </section>
  )
}
