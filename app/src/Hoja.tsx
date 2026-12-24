import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { anclar, leerCajas, ubicar, type Caja, type Punto, type Tramo } from './anclas'

export type Herramienta = 'leer' | 'resaltador' | 'lapiz'
export interface Trazo {
  herramienta: Exclude<Herramienta, 'leer'>
  tramos: Tramo[]
}

const ESTILO = {
  resaltador: { color: '#ffd400', grosor: 20 },
  lapiz: { color: '#c81e3a', grosor: 2.5 },
} as const

interface Props {
  svg: string
  herramienta: Herramienta
  trazos: Trazo[]
  alTrazar: (t: Trazo) => void
  alPasar: (paso: 1 | -1) => void
  alMedir: (demoras: number[]) => void
}

export function Hoja({ svg, herramienta, trazos, alTrazar, alPasar, alMedir }: Props) {
  const hoja = useRef<HTMLDivElement>(null)
  const musica = useRef<HTMLDivElement>(null)
  const lienzo = useRef<HTMLCanvasElement>(null)
  const enCurso = useRef<{ puntero: number; puntos: Punto[]; dibujados: number; demoras: number[]; cuadro: number } | null>(null)
  const [cajas, setCajas] = useState<Caja[]>([])

  useLayoutEffect(() => {
    musica.current!.innerHTML = svg
    setCajas(leerCajas(hoja.current!.querySelector('.musica')!))
  }, [svg])

  useEffect(() => {
    const c = lienzo.current!
    const ajustar = () => {
      const escala = window.devicePixelRatio || 1
      c.width = c.clientWidth * escala
      c.height = c.clientHeight * escala
      c.getContext('2d')!.scale(escala, escala)
    }
    const observador = new ResizeObserver(ajustar)
    observador.observe(c)
    return () => observador.disconnect()
  }, [])

  const punto = (e: { clientX: number; clientY: number }): Punto => {
    const r = hoja.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  function empezar(e: PointerEvent) {
    if (herramienta === 'leer') {
      const { x } = punto(e)
      const ancho = hoja.current!.clientWidth
      if (x < ancho * 0.25) alPasar(-1)
      else if (x > ancho * 0.75) alPasar(1)
      return
    }
    if (enCurso.current) return // Un segundo dedo o la palma no cortan el trazo.
    hoja.current!.setPointerCapture(e.pointerId)
    enCurso.current = { puntero: e.pointerId, puntos: [punto(e)], dibujados: 0, demoras: [], cuadro: 0 }
  }

  function mover(e: PointerEvent) {
    const t = enCurso.current
    if (!t || t.puntero !== e.pointerId || herramienta === 'leer') return
    const eventos = e.nativeEvent.getCoalescedEvents?.() ?? []
    t.puntos.push(...(eventos.length ? eventos : [e]).map(punto))
    const llegada = e.timeStamp
    t.cuadro ||= requestAnimationFrame(() => {
      t.cuadro = 0
      if (enCurso.current !== t) return
      const g = lienzo.current!.getContext('2d')!
      const { color, grosor } = ESTILO[herramienta]
      g.strokeStyle = color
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
    const c = lienzo.current!
    c.getContext('2d')!.clearRect(0, 0, c.clientWidth, c.clientHeight)
    if (t.demoras.length) alMedir(t.demoras)
    if (herramienta === 'leer' || e.type === 'pointercancel' || t.puntos.length < 2) return
    const tramos = anclar(t.puntos, cajas)
    if (tramos.length) alTrazar({ herramienta, tramos })
  }

  return (
    <div
      ref={hoja}
      className="hoja"
      onPointerDown={empezar}
      onPointerMove={mover}
      onPointerUp={terminar}
      onPointerCancel={terminar}
    >
      <svg className="capa" aria-hidden="true">
        {trazos.map((t, i) => (
          <g key={i} opacity={t.herramienta === 'resaltador' ? 0.55 : 1}>
            {t.tramos.map((tramo, j) => {
              const puntos = ubicar(tramo, cajas)
              if (!puntos) return null
              const { color, grosor } = ESTILO[t.herramienta]
              return (
                <polyline
                  key={j}
                  points={puntos.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
                  fill="none"
                  stroke={color}
                  strokeWidth={grosor}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )
            })}
          </g>
        ))}
      </svg>
      <canvas ref={lienzo} className={`capa ${herramienta}`} />
      {/* Las marcas van debajo de la música: no la tapan y no hace falta mezclar capas. */}
      <div ref={musica} className="musica" />
    </div>
  )
}
