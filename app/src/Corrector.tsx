import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import * as corregir from './corregir'
import { FIGURAS, type Figura, type Nota, type Tramo } from './corregir'
import * as datos from './datos'
import type { Obra } from './datos'
import { abrir, dibujar } from './motor'
import { abrirPdf, type Pdf } from './pdf'
import { useMedidas } from './useMedidas'

/** Una nota o silencio por su identificador, o un acorde por su lugar en el compás. */
type Eleccion = { nota: string } | { compas: string; acorde: number }

const RADIO = 30
const MAX_DESHACER = 30
const EN_ESPANOL: Record<string, string> = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' }
const SIGNOS: Record<number, string> = { [-2]: '♭♭', [-1]: '♭', 0: '', 1: '♯', 2: '♯♯' }
const NOMBRE_FIGURA: [Figura, string][] = [['whole', 'Redonda'], ['half', 'Blanca'], ['quarter', 'Negra'], ['eighth', 'Corchea'], ['16th', 'Semicorchea']]

const leer = (xml: string) => new DOMParser().parseFromString(xml, 'application/xml')
const orden = (compas: string) => Number(compas.slice(1))

interface Props {
  obra: Obra
  musicxml: string
  compas: string
  alCambiar: (musicxml: string) => void
  alRevisar: (revisados: string[]) => void
  alCerrar: (compas: string) => void
}

/** Compara la partitura digital con el original, renglón por renglón, y corrige lo que se leyó mal. */
export function Corrector({ obra, musicxml, compas, alCambiar, alRevisar, alCerrar }: Props) {
  const [xml, setXml] = useState(musicxml)
  const doc = useRef<Document>(undefined)
  doc.current ??= leer(musicxml)
  const [hechos, setHechos] = useState<string[]>([])
  const [error, setError] = useState<string>()
  const [eleccion, setEleccion] = useState<Eleccion>()

  const tramos = useMemo(() => corregir.dividir(doc.current!), [xml])
  const dudosos = useMemo(() => corregir.compasesDudosos(doc.current!).filter((c) => !obra.revisados?.includes(c)), [xml, obra.revisados])
  const [actual, setActual] = useState(() => Math.max(0, tramos.findIndex((t) => orden(compas || 'c1') <= t.hasta)))
  const tramo = tramos[Math.min(actual, tramos.length - 1)]!
  const enEste = dudosos.filter((c) => orden(c) >= tramo.desde && orden(c) <= tramo.hasta)
  const conDudas = tramos.flatMap((t, i) => (dudosos.some((c) => orden(c) >= t.desde && orden(c) <= t.hasta) ? [i] : []))
  const siguienteDudoso = conDudas.find((i) => i > actual) ?? conDudas.find((i) => i !== actual)

  function guardar(nuevo: string) {
    setXml(nuevo)
    alCambiar(nuevo)
    datos.guardarCorreccion(obra.id, nuevo).catch(() => setError('No se pudo guardar la corrección. Revisá si queda espacio en el dispositivo.'))
  }

  /** Hace un cambio. Si devuelve otra elección, queda elegida. */
  function cambiar(accion: (d: Document) => Eleccion | void) {
    setError(undefined)
    try {
      const otra = accion(doc.current!)
      const nuevo = new XMLSerializer().serializeToString(doc.current!)
      if (nuevo === xml) return
      setHechos((h) => [...h, xml].slice(-MAX_DESHACER))
      guardar(nuevo)
      if (otra) setEleccion(otra)
    } catch (e) {
      doc.current = leer(xml)
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  function deshacer() {
    const antes = hechos.at(-1)
    if (!antes) return
    doc.current = leer(antes)
    setHechos((h) => h.slice(0, -1))
    setError(undefined)
    guardar(antes)
  }

  function ir(i: number) {
    setActual(i)
    setEleccion(undefined)
    setError(undefined)
  }

  function aNota(id: string | undefined) {
    if (!id) return
    setEleccion({ nota: id })
    const en = orden(corregir.leerNota(doc.current!, id).compas)
    setActual(tramos.findIndex((t) => en <= t.hasta))
  }

  let nota: Nota | undefined
  let acorde: Element | undefined
  if (eleccion && 'nota' in eleccion) {
    try {
      nota = corregir.leerNota(doc.current, eleccion.nota)
    } catch { /* Se deshizo el agregado de esa nota. */ }
  } else if (eleccion) acorde = corregir.acordesDe(doc.current, eleccion.compas)[eleccion.acorde]

  return (
    <>
      <div className="fila barra">
        <button className="principal" data-atras onClick={() => alCerrar(`c${tramo.desde}`)}>Listo</button>
        <div className="grupo" role="group" aria-label="Renglón">
          <button aria-label="Renglón anterior" disabled={actual === 0} onClick={() => ir(actual - 1)}>‹</button>
          <output>{actual + 1} de {tramos.length}</output>
          <button aria-label="Renglón siguiente" disabled={actual >= tramos.length - 1} onClick={() => ir(actual + 1)}>›</button>
        </div>
        {siguienteDudoso !== undefined && <button onClick={() => ir(siguienteDudoso)}>Ir a otro dudoso</button>}
        <button aria-label="Deshacer" disabled={!hechos.length} onClick={deshacer}>↶</button>
      </div>
      <div className={obra.archivos.pdf ? 'corrector' : 'corrector sola'}>
        {obra.archivos.pdf && <Original obra={obra} tramo={tramo} />}
        <Copia xml={xml} tramo={tramo} tamano={Math.max(45, obra.lectura.tamano)} dudosos={enEste} eleccion={eleccion} alElegir={setEleccion} alFallar={setError} />
        <section className="mesa" aria-label="Corregir">
          {error && <p role="alert">{error}</p>}
          {enEste.map((c) => (
            <div className="fila" key={c}>
              <p>En el compás {orden(c)} las duraciones no cierran.</p>
              <button onClick={() => alRevisar([...(obra.revisados ?? []), c])}>Está bien así</button>
            </div>
          ))}
          {!nota && !acorde && <p>Tocá una nota, una sílaba o un acorde para corregirlo.</p>}
          {acorde && eleccion && 'compas' in eleccion && (
            <div className="fila">
              <Campo clave={`${eleccion.compas} ${eleccion.acorde}`} nombre="Acorde" valor={corregir.leerAcorde(acorde)} alEscribir={(v) => cambiar(() => corregir.reescribirAcorde(acorde, v))} />
            </div>
          )}
          {nota && <Mesa nota={nota} cambiar={cambiar} alMover={(paso) => aNota(corregir.vecina(doc.current!, nota.id, paso))} />}
        </section>
      </div>
    </>
  )
}

interface PropsMesa {
  nota: Nota
  cambiar: (accion: (d: Document) => Eleccion | void) => void
  alMover: (paso: 1 | -1) => void
}

function Mesa({ nota, cambiar, alMover }: PropsMesa) {
  const { id, silencio, alteracion, figura, puntillo, estrofas } = nota
  const nombre = silencio ? 'Silencio' : `${EN_ESPANOL[nota.paso]}${SIGNOS[alteracion] ?? ''}`
  const boton = (texto: ReactNode, etiqueta: string, accion: (d: Document) => Eleccion | void, apretado?: boolean) => (
    <button aria-label={etiqueta} aria-pressed={apretado} onClick={() => cambiar(accion)}>{texto}</button>
  )
  return (
    <>
      <div className="fila">
        <button aria-label="Nota anterior" onClick={() => alMover(-1)}>‹</button>
        <output>{nombre}</output>
        <button aria-label="Nota siguiente" onClick={() => alMover(1)}>›</button>
        {!silencio && (
          <>
            <div className="grupo" role="group" aria-label="Altura">
              {boton('↓', 'Bajar la nota', (d) => corregir.moverPorPasos(d, id, -1))}
              {boton('↑', 'Subir la nota', (d) => corregir.moverPorPasos(d, id, 1))}
            </div>
            <div className="grupo" role="group" aria-label="Alteración">
              {([[-1, '♭', 'Bemol'], [0, '♮', 'Natural'], [1, '♯', 'Sostenido']] as const).map(([valor, signo, etiqueta]) => (
                <button key={valor} aria-label={etiqueta} aria-pressed={alteracion === valor} onClick={() => cambiar((d) => corregir.alterar(d, id, valor))}>{signo}</button>
              ))}
            </div>
          </>
        )}
      </div>
      <div className="fila">
        <div className="grupo" role="group" aria-label="Duración">
          {NOMBRE_FIGURA.map(([f, etiqueta]) => (
            <button key={f} aria-label={etiqueta} aria-pressed={figura === f} onClick={() => cambiar((d) => corregir.cambiarFigura(d, id, f, puntillo))}><DibujoDeFigura figura={f} /></button>
          ))}
          {!nota.adorno && boton('•', 'Puntillo', (d) => corregir.cambiarFigura(d, id, figura ?? 'whole', !puntillo), puntillo)}
        </div>
        {!nota.adorno && boton('Silencio', 'Silencio', (d) => corregir.alternarSilencio(d, id), silencio)}
        {!nota.adorno && boton('Agregar', 'Agregar una nota después', (d) => ({ nota: corregir.agregarDespues(d, id) }))}
        {boton('Quitar', 'Quitar la nota', (d) => {
          const otra = corregir.quitar(d, id)
          return otra ? { nota: otra } : undefined
        })}
      </div>
      <div className="fila">
        {!silencio && estrofas.map((e, i) => (
          <Campo
            key={e.numero}
            clave={`${id} ${e.numero}`}
            nombre={estrofas.length > 1 ? `Sílaba ${i + 1}` : 'Sílaba'}
            valor={e.texto}
            alEscribir={(v) => cambiar((d) => corregir.escribirSilaba(d, id, e.numero, v))}
          />
        ))}
        <Campo clave={`${id} acorde`} nombre="Acorde" valor={nota.acorde} alEscribir={(v) => cambiar((d) => corregir.escribirAcorde(d, id, v))} />
      </div>
    </>
  )
}

/** Se guarda al salir del campo o al tocar Intro. */
function Campo({ clave, nombre, valor, alEscribir }: { clave: string; nombre: string; valor: string; alEscribir: (v: string) => void }) {
  const alTeclear = (e: KeyboardEvent<HTMLInputElement>) => e.key === 'Enter' && e.currentTarget.blur()
  return (
    <label className="campo">
      {nombre}
      <input
        key={`${clave} ${valor}`}
        defaultValue={valor}
        placeholder={nombre === 'Acorde' ? 'Sol7' : 'con - si sigue'}
        autoComplete="off"
        autoCapitalize="none"
        enterKeyHint="done"
        onKeyDown={alTeclear}
        onBlur={(e) => e.target.value.trim() !== valor && alEscribir(e.target.value)}
      />
    </label>
  )
}

function DibujoDeFigura({ figura }: { figura: Figura }) {
  const hueca = FIGURAS[figura] >= 2
  const plicas = figura === 'eighth' ? 1 : figura === '16th' ? 2 : 0
  return (
    <svg width="18" height="28" viewBox="0 0 18 28" aria-hidden="true" stroke="currentColor" fill="none">
      <ellipse cx="7" cy="22" rx="5" ry="3.4" transform="rotate(-22 7 22)" fill={hueca ? 'none' : 'currentColor'} strokeWidth="1.8" />
      {figura !== 'whole' && <path d="M12 21V3" strokeWidth="1.5" />}
      {Array.from({ length: plicas }, (_, i) => <path key={i} d={`M12 ${3 + i * 5}c1 4 5 4 3.6 9`} strokeWidth="1.8" />)}
    </svg>
  )
}

interface PropsCopia {
  xml: string
  tramo: Tramo
  tamano: number
  dudosos: string[]
  eleccion: Eleccion | undefined
  alElegir: (e: Eleccion) => void
  alFallar: (mensaje: string) => void
}

/** El renglón en su versión digital. Se toca lo que está mal. */
function Copia({ xml, tramo, tamano, dudosos, eleccion, alElegir, alFallar }: PropsCopia) {
  const [zona, medidas] = useMedidas<HTMLElement>()
  const musica = useRef<HTMLDivElement>(null)
  const [svg, setSvg] = useState('')
  const ancho = medidas?.ancho

  useEffect(() => {
    if (!ancho) return
    let vigente = true
    abrir(xml, { ancho, alto: 1000, tamano, semitonos: 0, tramo: { desde: tramo.desde, hasta: tramo.hasta } }, '')
      .then(() => dibujar(1))
      .then((r) => vigente && setSvg(r.svg), (e: Error) => vigente && alFallar(e.message))
    return () => { vigente = false }
  }, [xml, ancho, tamano, tramo.desde, tramo.hasta])

  useLayoutEffect(() => {
    if (svg) musica.current!.innerHTML = svg
  }, [svg])

  useLayoutEffect(() => {
    const m = musica.current!
    m.querySelectorAll('.elegida, .dudosa').forEach((e) => e.classList.remove('elegida', 'dudosa'))
    dudosos.forEach((c) => m.querySelector(`[id="${c}"]`)?.classList.add('dudosa'))
    if (!eleccion) return
    const elegida = 'nota' in eleccion ? m.querySelector(`[id="${eleccion.nota}"]`) : m.querySelector(`[id="${eleccion.compas}"]`)?.querySelectorAll('g.harm')[eleccion.acorde]
    elegida?.classList.add('elegida')
    elegida?.scrollIntoView({ block: 'nearest' })
  }, [svg, eleccion, dudosos.join()])

  function tocar(e: MouseEvent) {
    const cerca = [...musica.current!.querySelectorAll('g.notehead, g.rest, g.mRest, g.multiRest, g.harm, g.syl')].map((g) => {
      const r = g.getBoundingClientRect()
      return { g, d: Math.hypot(Math.max(r.left - e.clientX, 0, e.clientX - r.right), Math.max(r.top - e.clientY, 0, e.clientY - r.bottom)) }
    }).sort((a, b) => a.d - b.d)[0]
    if (!cerca || cerca.d > RADIO) return
    const compas = cerca.g.closest('.measure')!
    if (cerca.g.matches('.harm')) return alElegir({ compas: compas.id, acorde: [...compas.querySelectorAll('g.harm')].indexOf(cerca.g) })
    const nota = cerca.g.matches('.rest, .mRest') ? cerca.g : cerca.g.closest('.note') ?? cerca.g.closest('.chord')?.querySelector('.note')
    if (nota) alElegir({ nota: nota.id })
  }

  return (
    <section ref={zona} className="copia" aria-label="Partitura digital" onClick={tocar}>
      <div ref={musica} />
    </section>
  )
}

/** La página del PDF, corrida hasta el renglón que se está corrigiendo. */
function Original({ obra, tramo }: { obra: Obra; tramo: Tramo }) {
  const [zona, medidas] = useMedidas<HTMLElement>()
  const papel = useRef<HTMLDivElement>(null)
  const [pdf, setPdf] = useState<Pdf>()
  const [pagina, setPagina] = useState(obra.lectura.paginaPdf)
  const [error, setError] = useState<string>()
  const { original } = tramo

  useEffect(() => {
    let abierto: Pdf | undefined
    let vigente = true
    datos.leerArchivo(obra.id, 'pdf').then((c) => abrirPdf(c as ArrayBuffer)).then((p) => {
      abierto = p
      if (vigente) setPdf(p)
      else p.cerrar()
    }, (e: Error) => vigente && setError(e.message))
    return () => {
      vigente = false
      abierto?.cerrar()
    }
  }, [obra.id])

  const paginaDelTramo = original && (obra.conMusica?.[original.orden] ?? original.orden + 1)
  useEffect(() => {
    if (paginaDelTramo) setPagina(paginaDelTramo)
  }, [tramo.desde, paginaDelTramo])

  useEffect(() => {
    if (!pdf || !medidas) return
    let vigente = true
    const n = Math.min(pagina, pdf.paginas)
    const ancho = Math.max(medidas.ancho, 560)
    void Promise.all([pdf.medidas(n), pdf.dibujar(n, ancho, window.devicePixelRatio || 1)]).then(([hoja, canvas]) => {
      if (!vigente) return
      canvas.style.width = `${ancho}px`
      papel.current!.replaceChildren(canvas)
      const z = zona.current!
      // El renglón queda en el medio, con lugar para la letra y los acordes.
      if (original && n === paginaDelTramo) z.scrollTop = ((original.arriba + original.abajo) / 2) * (ancho / hoja.ancho) - z.clientHeight / 2
      else z.scrollTop = 0
    }, () => vigente && setError(`No se pudo mostrar la página ${n}.`))
    return () => { vigente = false }
  }, [pdf, medidas, pagina, tramo.desde])

  return (
    <div className="marco original">
      <section ref={zona} className="rollo" aria-label="PDF original">
        {error && <p role="alert">{error}</p>}
        <div ref={papel} className="hojaOriginal" />
      </section>
      {pdf && pdf.paginas > 1 && (
        <div className="grupo paginas">
          <button aria-label="Página anterior del PDF" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>‹</button>
          <output>{Math.min(pagina, pdf.paginas)} / {pdf.paginas}</output>
          <button aria-label="Página siguiente del PDF" disabled={pagina >= pdf.paginas} onClick={() => setPagina(pagina + 1)}>›</button>
        </div>
      )}
    </div>
  )
}
