import { useEffect, useRef, useState } from 'react'
import { Aguja, type Medida } from './afinacion'
import { Falla } from './Falla'
import { seguirAltura } from './microfono'
import { NOTAS } from './musica'

const GUARDADO = 'la'
const LA = { min: 430, max: 450 }
/** Menos que esto, en semitonos, es estar afinado. */
const AFINADA = 0.18

function leerLa(): number {
  const la = Number(localStorage.getItem(GUARDADO))
  return la >= LA.min && la <= LA.max ? la : 440
}

export const juzgar = (desvio: number) => (Math.abs(desvio) <= AFINADA ? 'Afinada' : desvio > 0 ? 'Alta' : 'Baja')

/** Muestra qué nota se canta y cuánto se desvía. Sirve con cualquier obra, porque no mira la partitura. */
export function Afinador({ alCerrar }: { alCerrar: () => void }) {
  const aguja = useRef(new Aguja())
  const marca = useRef<HTMLElement>(null)
  const [nota, setNota] = useState<number>()
  const [juicio, setJuicio] = useState<string>()
  const [la, setLa] = useState(leerLa)
  const [error, setError] = useState<unknown>()
  const cerrar = useRef(alCerrar)
  cerrar.current = alCerrar

  useEffect(() => { aguja.current.la = la }, [la])

  useEffect(() => {
    const corte = new AbortController()
    let ultima: Medida | undefined
    const fallar = (e: unknown) => {
      if (corte.signal.aborted) return
      setNota(undefined)
      setJuicio(undefined)
      setError(e)
    }
    // Recién en el turno siguiente: en desarrollo, React monta dos veces.
    const inicio = setTimeout(() => {
      seguirAltura((hora, altura) => {
        const m = aguja.current.mover(hora, altura)
        if (m === ultima) return
        ultima = m
        marca.current?.style.setProperty('--desvio', String(Math.max(-0.5, Math.min(0.5, m?.desvio ?? 0))))
        setNota(m?.nota)
        setJuicio(m && juzgar(m.desvio))
      }, corte.signal).then(() => corte.signal.aborted || cerrar.current(), fallar)
    })
    return () => {
      clearTimeout(inicio)
      corte.abort()
    }
  }, [])

  function cambiarLa(paso: number) {
    setLa(la + paso)
    localStorage.setItem(GUARDADO, String(la + paso))
  }

  return (
    <section className="escucha afinador" aria-label="Afinador">
      <div className="fila">
        <strong className="nota">{nota === undefined ? '–' : NOTAS[nota % 12]}</strong>
        <i ref={marca} className={`aguja ${juicio ? '' : 'quieta'} ${juicio === 'Afinada' ? 'bien' : ''}`} aria-hidden="true" />
        <span className="juicio">{juicio ?? (error ? '' : 'Cantá una nota')}</span>
        <div className="grupo" role="group" aria-label="La de referencia">
          <button aria-label="Bajar el La de referencia" disabled={la <= LA.min} onClick={() => cambiarLa(-1)}>−</button>
          <output>La {la}</output>
          <button aria-label="Subir el La de referencia" disabled={la >= LA.max} onClick={() => cambiarLa(1)}>+</button>
        </div>
        <button className="principal" data-atras onClick={alCerrar}>Listo</button>
      </div>
      {error !== undefined && <Falla error={error} />}
    </section>
  )
}
