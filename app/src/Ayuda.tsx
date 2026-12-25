import { useEffect, useRef } from 'react'
import { INSTRUCTIVO, TEMAS, type Bloque, type Tema, type Trozo } from './instructivo'

/** El instructivo completo. Con un tema, se abre directo ahí. */
export function Ayuda({ tema, alCerrar }: { tema?: Tema; alCerrar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const texto = useRef<HTMLDivElement>(null)
  const titulos = useRef(new Map<string, HTMLElement | null>())
  const ir = (titulo: string) => titulos.current.get(titulo)?.scrollIntoView()

  useEffect(() => {
    if (!dialogo.current!.open) dialogo.current!.showModal()
    dialogo.current!.focus()
    if (tema) ir(TEMAS[tema])
  }, [tema])

  return (
    <dialog ref={dialogo} className="ayuda" tabIndex={-1} aria-label="Ayuda" onClose={alCerrar}>
      <header className="fila">
        <h1>Ayuda</h1>
        <button onClick={() => texto.current!.scrollTo(0, 0)}>Índice</button>
        <button className="principal" onClick={() => dialogo.current!.close()}>Cerrar</button>
      </header>
      <div ref={texto} className="instructivo">
        <nav aria-label="Índice">
          {INSTRUCTIVO.filter((s) => s.nivel > 1).map((s) => <button key={s.titulo} onClick={() => ir(s.titulo)}>{s.titulo}</button>)}
        </nav>
        {INSTRUCTIVO.map((s) => {
          const Titulo = s.nivel > 2 ? 'h3' : 'h2'
          return (
            <section key={s.titulo}>
              <Titulo ref={(e) => { titulos.current.set(s.titulo, e) }}>{s.titulo}</Titulo>
              {s.bloques.map((b, i) => <Contenido key={i} bloque={b} />)}
            </section>
          )
        })}
      </div>
    </dialog>
  )
}

function Contenido({ bloque: b }: { bloque: Bloque }) {
  if (b.tipo === 'parrafo') return <p><Texto trozos={b.trozos} /></p>
  if (b.tipo === 'capturas') {
    return <div className="capturas">{b.capturas.map((c) => <img key={c.url} src={c.url} alt={c.descripcion} width={600} height={1005} />)}</div>
  }
  if (b.tipo === 'lista') {
    const Lista = b.numerada ? 'ol' : 'ul'
    return <Lista>{b.items.map((t, i) => <li key={i}><Texto trozos={t} /></li>)}</Lista>
  }
  const [encabezado, ...filas] = b.filas
  return (
    <table>
      <thead><tr>{encabezado!.map((c, i) => <th key={i}><Texto trozos={c} /></th>)}</tr></thead>
      <tbody>{filas.map((f, i) => <tr key={i}>{f.map((c, j) => <td key={j}><Texto trozos={c} /></td>)}</tr>)}</tbody>
    </table>
  )
}

const Texto = ({ trozos }: { trozos: Trozo[] }) => trozos.map((t, i) =>
  typeof t === 'string' ? t : 'negrita' in t ? <b key={i}>{t.negrita}</b> : <code key={i}>{t.codigo}</code>)
