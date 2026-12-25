import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { anclar, distanciaATrazo, fijar, ubicar, type Caja, type Punto } from './anclas'
import type { Marca } from './datos'
import { esRegulador, SIMBOLOS, type Simbolo } from './simbolos'

export type Herramienta = 'leer' | Marca['herramienta'] | 'borrador'
export type Trazo = Pick<Marca, 'herramienta' | 'grosor' | 'tramos' | 'contenido'>

/** Los colores salen del tema: sobre papel oscuro, la misma tinta no se vería. */
const TINTA = 'var(--marca)'
const ESTILO = {
  resaltador: { color: '--resaltador', grosor: 20 },
  lapiz: { color: '--marca', grosor: 2.5 },
} as const

/** Margen para acertarle con el dedo a una marca finita. */
const RADIO = 12
/** Menos que esto es un toque, no un arrastre. */
const TOQUE = 8
const MAX_PIXELES = 6_000_000

export interface Anotar {
  herramienta: Herramienta
  simbolo: Simbolo
  marcas: Marca[]
  alTrazar: (t: Trazo) => void
  alMover: (m: Marca, t: Trazo) => void
  /** Pide el texto de una marca nueva o existente. */
  alEscribir: (t: Trazo | Marca) => void
  alBorrar: (m: Marca) => void
  alMedir: (demoras: number[]) => void
}

interface Props extends Anotar {
  cajas: Caja[]
  /** Compases que conviene revisar. */
  dudosos?: string[]
  /** El compás que se escucha o que se está eligiendo. */
  senalado?: string
  /** El primer y el último compás de lo que se repite, contados desde 1. */
  tramo?: [number, number]
  style?: CSSProperties
  /** La música, en papel transparente: se dibuja encima de las marcas. */
  children: ReactNode
}

interface EnCurso {
  puntero: number
  puntos: Punto[]
  dibujados: number
  demoras: number[]
  cuadro: number
  borradas: Set<string>
  /** Texto o símbolo que se está moviendo. */
  agarrada?: Marca
}

const esTrazo = (h: Herramienta) => h === 'resaltador' || h === 'lapiz'

/** El alto de un texto o símbolo. En el PDF no se sabe cuánto mide un pentagrama: la hoja es una sola caja. */
function altoRelativo(h: Herramienta, caja: Caja): number {
  const esHoja = caja.alto > 200
  return h === 'texto' ? (esHoja ? 20 / caja.alto : 0.65) : esHoja ? 34 / caja.alto : 1.1
}

export function Hoja({ cajas, dudosos, senalado, tramo, style, children, herramienta, simbolo, marcas, alTrazar, alMover, alEscribir, alBorrar, alMedir }: Props) {
  const hoja = useRef<HTMLDivElement>(null)
  const lienzo = useRef<HTMLCanvasElement>(null)
  const enCurso = useRef<EnCurso | null>(null)
  /** Lo que se ve mientras se arrastra un texto o símbolo. */
  const [enMano, setEnMano] = useState<Trazo & { id?: string }>()

  useEffect(() => {
    const c = lienzo.current!
    const ajustar = () => {
      const [ancho, alto] = [c.clientWidth, c.clientHeight]
      if (!ancho || !alto) return
      const escala = Math.min(window.devicePixelRatio || 1, Math.sqrt(MAX_PIXELES / (ancho * alto)))
      c.width = ancho * escala
      c.height = alto * escala
      c.getContext('2d')!.scale(escala, escala)
    }
    const observador = new ResizeObserver(ajustar)
    observador.observe(c)
    return () => observador.disconnect()
  }, [])

  const anotando = herramienta !== 'leer'
  useEffect(() => {
    if (!anotando) return
    // Sin esto, después de un trazo rápido el navegador se come el toque siguiente, y al
    // abrir el cuadro de texto le manda el mismo toque que lo abrió.
    const h = hoja.current!
    const frenar = (e: TouchEvent) => e.preventDefault()
    h.addEventListener('touchstart', frenar, { passive: false })
    return () => h.removeEventListener('touchstart', frenar)
  }, [anotando])

  const punto = (e: { clientX: number; clientY: number }): Punto => {
    const r = hoja.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  function toca(p: Punto, m: Marca): boolean {
    if (esTrazo(m.herramienta)) {
      return m.tramos.some((tramo) => {
        const u = ubicar(tramo, cajas)
        return u && distanciaATrazo(p, u.puntos) <= (m.grosor * u.caja.alto) / 2 + RADIO
      })
    }
    const dibujo = hoja.current!.querySelector(`[data-marca="${m.id}"]`)?.getBoundingClientRect()
    if (!dibujo?.width) return false
    const r = hoja.current!.getBoundingClientRect()
    const [x, y] = [p.x + r.left, p.y + r.top]
    return Math.hypot(Math.max(dibujo.left - x, 0, x - dibujo.right), Math.max(dibujo.top - y, 0, y - dibujo.bottom)) <= RADIO
  }

  function borrarEn(p: Punto, borradas: Set<string>) {
    for (const m of marcas) {
      if (borradas.has(m.id) || !toca(p, m)) continue
      borradas.add(m.id)
      alBorrar(m)
    }
  }

  /** El texto o símbolo que quedaría si se levantara el dedo ahora. */
  function colocar(t: EnCurso, p: Punto): (Trazo & { id?: string }) | undefined {
    const inicio = t.puntos[0]!
    if (t.agarrada) {
      const u = ubicar(t.agarrada.tramos[0]!, cajas)
      const tramos = u && fijar(u.puntos.map((q) => ({ x: q.x + p.x - inicio.x, y: q.y + p.y - inicio.y })), cajas)
      return tramos && { ...t.agarrada, tramos }
    }
    const regulador = herramienta === 'simbolo' && esRegulador(simbolo)
    // Un regulador se estira con el dedo. Con un toque solo, queda de un largo cómodo.
    const largo = Math.abs(p.x - inicio.x) > 24 ? p.x - inicio.x : 80
    const puntos = regulador
      ? [{ x: Math.min(inicio.x, inicio.x + largo), y: inicio.y }, { x: Math.max(inicio.x, inicio.x + largo), y: inicio.y }]
      : [p]
    const tramos = fijar(puntos, cajas)
    const caja = tramos[0] && ubicar(tramos[0], cajas)?.caja
    if (!caja || (herramienta !== 'texto' && herramienta !== 'simbolo')) return undefined
    return { herramienta, grosor: altoRelativo(herramienta, caja), tramos, contenido: herramienta === 'simbolo' ? simbolo : '' }
  }

  function empezar(e: PointerEvent) {
    // Un segundo dedo o la palma no cortan el trazo.
    if (herramienta === 'leer' || enCurso.current || e.button > 0) return
    hoja.current!.setPointerCapture(e.pointerId)
    const p = punto(e)
    const t: EnCurso = { puntero: e.pointerId, puntos: [p], dibujados: 0, demoras: [], cuadro: 0, borradas: new Set() }
    enCurso.current = t
    if (herramienta === 'borrador') borrarEn(p, t.borradas)
    else if (!esTrazo(herramienta)) t.agarrada = marcas.findLast((m) => m.herramienta === herramienta && toca(p, m))
    if (herramienta === 'simbolo' && !t.agarrada) setEnMano(colocar(t, p))
  }

  function mover(e: PointerEvent) {
    const t = enCurso.current
    if (!t || t.puntero !== e.pointerId || herramienta === 'leer') return
    const eventos = e.nativeEvent.getCoalescedEvents?.() ?? []
    const nuevos = (eventos.length ? eventos : [e]).map(punto)
    if (herramienta === 'borrador') return nuevos.forEach((p) => borrarEn(p, t.borradas))
    t.puntos.push(...nuevos)
    if (herramienta === 'texto' || herramienta === 'simbolo') {
      if (t.agarrada || herramienta === 'simbolo') setEnMano(colocar(t, punto(e)))
      return
    }
    const llegada = e.timeStamp
    const { color, grosor } = ESTILO[herramienta]
    t.cuadro ||= requestAnimationFrame(() => {
      t.cuadro = 0
      if (enCurso.current !== t) return
      const g = lienzo.current!.getContext('2d')!
      g.strokeStyle = getComputedStyle(lienzo.current!).getPropertyValue(color)
      g.lineWidth = grosor
      g.lineCap = g.lineJoin = 'round'
      g.beginPath()
      t.puntos.slice(Math.max(0, t.dibujados - 1)).forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)))
      g.stroke()
      t.dibujados = t.puntos.length
      t.demoras.push(performance.now() - llegada)
    })
  }

  function terminar(e: PointerEvent) {
    const t = enCurso.current
    if (!t || t.puntero !== e.pointerId) return
    enCurso.current = null
    setEnMano(undefined)
    const c = lienzo.current!
    c.getContext('2d')!.clearRect(0, 0, c.clientWidth, c.clientHeight)
    if (t.demoras.length) alMedir(t.demoras)
    if (e.type === 'pointercancel') return
    if (herramienta === 'texto' || herramienta === 'simbolo') {
      const p = punto(e)
      const quieto = Math.hypot(p.x - t.puntos[0]!.x, p.y - t.puntos[0]!.y) < TOQUE
      const nueva = colocar(t, p)
      if (!nueva) return
      if (t.agarrada && !quieto) alMover(t.agarrada, nueva)
      else if (herramienta === 'texto') alEscribir(t.agarrada ?? nueva)
      else if (!t.agarrada) alTrazar(nueva)
      return
    }
    if (herramienta === 'leer' || herramienta === 'borrador' || t.puntos.length < 2) return
    const tramos = anclar(t.puntos, cajas)
    const caja = tramos[0] && ubicar(tramos[0], cajas)?.caja
    if (caja) alTrazar({ herramienta, grosor: ESTILO[herramienta].grosor / caja.alto, tramos })
  }

  return (
    <div
      ref={hoja}
      className={`hoja ${herramienta}`}
      style={style}
      onPointerDown={empezar}
      onPointerMove={mover}
      onPointerUp={terminar}
      onPointerCancel={terminar}
    >
      <svg className="capa" aria-hidden="true">
        {dudosos && cajas.filter((c) => dudosos.includes(c.compas)).map((c) => (
          <rect key={`${c.compas} ${c.pentagrama}`} className="dudoso" x={c.x} y={c.y - c.alto * 0.25} width={c.ancho} height={c.alto * 1.5} />
        ))}
        {tramo && <Repite cajas={cajas} tramo={tramo} />}
        <Senal cajas={cajas.filter((c) => c.compas === senalado)} />
        {marcas.map((m) => <Dibujo key={m.id} id={m.id} marca={enMano?.id === m.id ? enMano : m} cajas={cajas} />)}
        {enMano && !enMano.id && <Dibujo marca={enMano} cajas={cajas} />}
      </svg>
      <canvas ref={lienzo} className="capa" />
      {/* Las marcas van debajo de la música: no la tapan y no hace falta mezclar capas. */}
      {children}
    </div>
  )
}

/** Marca un compás entero, de su primer pentagrama al último. */
function Senal({ cajas }: { cajas: Caja[] }) {
  const [primera, ultima] = [cajas[0], cajas.at(-1)]
  if (!primera || !ultima) return null
  const aire = primera.alto * 0.5
  return <rect className="senalado" x={primera.x} y={primera.y - aire} width={primera.ancho} height={ultima.y + ultima.alto - primera.y + 2 * aire} rx="6" />
}

/** Una franja sobre los compases que se repiten, con una barra al principio y otra al final. */
function Repite({ cajas, tramo: [desde, hasta] }: { cajas: Caja[]; tramo: [number, number] }) {
  const compases = new Set(cajas.map((c) => Number(c.compas.slice(1))).filter((n) => n >= desde && n <= hasta))
  return [...compases].map((n) => {
    const suyas = cajas.filter((c) => c.compas === `c${n}`)
    const [arriba, abajo] = [suyas[0]!, suyas.at(-1)!]
    const aire = arriba.alto * 0.5
    const [y, alto] = [arriba.y - aire, abajo.y + abajo.alto - arriba.y + 2 * aire]
    return (
      <g key={n} className="repite">
        <rect x={arriba.x} y={y} width={arriba.ancho} height={alto} />
        {n === desde && <rect className="borde" x={arriba.x} y={y} width="5" height={alto} />}
        {n === hasta && <rect className="borde" x={arriba.x + arriba.ancho - 5} y={y} width="5" height={alto} />}
      </g>
    )
  })
}

/** Una anotación. También se usa para exportar. */
export function Dibujo({ id, marca, cajas }: { id?: string; marca: Trazo; cajas: Caja[] }) {
  return (
    <g data-marca={id} className={marca.herramienta}>
      {marca.tramos.map((tramo, i) => {
        const u = ubicar(tramo, cajas)
        if (!u) return null
        const alto = marca.grosor * u.caja.alto
        const [a, b] = u.puntos
        if (marca.herramienta === 'texto') {
          return <text key={i} x={a!.x} y={a!.y} fontSize={alto} fill={TINTA} dominantBaseline="central">{marca.contenido}</text>
        }
        if (marca.herramienta === 'simbolo') {
          if (b && esRegulador(marca.contenido)) {
            const [punta, boca] = marca.contenido === 'crescendo' ? [a!, b] : [b, a!]
            const abre = alto * 0.2
            return <polyline key={i} points={`${boca.x},${boca.y - abre} ${punta.x},${punta.y} ${boca.x},${boca.y + abre}`} fill="none" stroke={TINTA} strokeWidth={Math.max(1.5, alto * 0.05)} strokeLinejoin="round" />
          }
          const dibujo = SIMBOLOS[marca.contenido as keyof typeof SIMBOLOS]
          return dibujo && <path key={i} d={dibujo.trazo} transform={`translate(${a!.x} ${a!.y}) scale(${alto / 1000})`} fill={TINTA} />
        }
        return (
          <polyline
            key={i}
            points={u.puntos.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
            fill="none"
            stroke={`var(${ESTILO[marca.herramienta].color})`}
            strokeWidth={alto}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )
      })}
    </g>
  )
}
