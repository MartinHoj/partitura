import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react'
import type { Lectura } from './datos'
import { leerMusica } from './musica'
import { compasALaVista, estaOculto, leerPartes, verComo } from './partes'
import { Reproductor } from './reproductor'

const PULSO = { min: 30, max: 220, paso: 4 }
const nombrarCompas = (compas: string) => `Compás ${compas.slice(1)}`

export interface Mando { irA: (compas: string) => void }

interface Props {
  musicxml: string
  lectura: Lectura
  mando: Ref<Mando>
  alLeer: (cambio: Partial<Lectura>) => void
  /** El compás que suena, o ninguno. */
  alPasar: (compas: string | undefined) => void
  alCerrar: () => void
}

/** Escucha la partitura tal como se ve, con volumen por parte. Una parte oculta también suena: sirve para cantar con el piano sin verlo. */
export function Escucha({ musicxml, lectura, mando, alLeer, alPasar, alCerrar }: Props) {
  const { semitonos, ocultos, sonido = {} } = lectura
  const lista = useMemo(() => leerPartes(musicxml), [musicxml])
  // Mostrar u ocultar una parte no cambia lo que suena.
  const propios = JSON.stringify(lista.map((p) => lectura.partes?.[p.id]?.semitonos ?? 0))
  const musica = useMemo(() => {
    const todas = Object.fromEntries(lista.map((p) => [p.id, { semitonos: lectura.partes?.[p.id]?.semitonos ?? 0, oculta: false }]))
    const doc = new DOMParser().parseFromString(verComo(musicxml, semitonos, todas), 'application/xml')
    return leerMusica(doc, (n) => estaOculto(n, ocultos))
  }, [musicxml, semitonos, propios, ocultos])

  const reproductor = useRef<Reproductor>(undefined)
  const [suena, setSuena] = useState(false)
  const [compas, setCompas] = useState(() => compasALaVista(lectura.compas || 'c1', ocultos))
  const [verVolumen, setVerVolumen] = useState(false)
  const pulso = sonido.pulso ?? Math.round(musica.pulso)
  const volumenDe = (id: string) => sonido.volumen?.[id] ?? 1

  const pasar = useRef(alPasar)
  pasar.current = alPasar

  useEffect(() => {
    const r = new Reproductor(musica, {
      partes: lista,
      alPasar: (c) => {
        if (c) setCompas(c)
        else {
          setSuena(false)
          setCompas(musica.recorrido[0]?.compas ?? 'c1')
        }
        pasar.current(c)
      },
    })
    r.irA(compas)
    reproductor.current = r
    const alSalir = () => {
      if (document.visibilityState === 'visible' || !r.activo) return
      r.pausar()
      setSuena(false)
    }
    document.addEventListener('visibilitychange', alSalir)
    return () => {
      document.removeEventListener('visibilitychange', alSalir)
      r.cerrar()
      pasar.current(undefined)
    }
  }, [lista])

  const primera = useRef(true)
  useEffect(() => {
    if (!primera.current) reproductor.current!.cambiar(musica)
    primera.current = false
  }, [musica])
  useEffect(() => reproductor.current!.cambiarVelocidad(pulso / musica.pulso), [pulso, musica])
  useEffect(() => lista.forEach((p) => reproductor.current!.cambiarVolumen(p.id, volumenDe(p.id))), [lista, sonido.volumen])

  function irA(c: string) {
    reproductor.current!.irA(c)
    setCompas(c)
    alPasar(c)
  }
  useImperativeHandle(mando, () => ({ irA }))

  function alternar() {
    const r = reproductor.current!
    if (r.activo) r.pausar()
    else r.tocar()
    setSuena(r.activo)
  }

  const cambiarPulso = (n: number) => alLeer({ sonido: { ...sonido, pulso: Math.min(PULSO.max, Math.max(PULSO.min, n)) } })
  const cambiarVolumen = (id: string, v: number) => alLeer({ sonido: { ...sonido, volumen: { ...sonido.volumen, [id]: v } } })

  return (
    <section className="fila" aria-label="Escuchar">
      <button className="principal" aria-label={suena ? 'Pausar' : 'Tocar'} onClick={alternar}>
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d={suena ? 'M4 3h4v14H4zM12 3h4v14h-4z' : 'M5 2.5v15L17 10z'} /></svg>
      </button>
      <button aria-label="Ir al principio" onClick={() => irA(musica.recorrido[0]?.compas ?? 'c1')}>
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="M4 3h2.5v14H4zM17 3v14L7.5 10z" /></svg>
      </button>
      <span className="cual">{nombrarCompas(compas)}</span>
      <div className="grupo" role="group" aria-label="Velocidad">
        <button aria-label="Más lento" disabled={pulso <= PULSO.min} onClick={() => cambiarPulso(pulso - PULSO.paso)}>−</button>
        <output>♩ = {pulso}</output>
        <button aria-label="Más rápido" disabled={pulso >= PULSO.max} onClick={() => cambiarPulso(pulso + PULSO.paso)}>+</button>
      </div>
      {lista.length > 0 && <button aria-pressed={verVolumen} onClick={() => setVerVolumen((v) => !v)}>Volumen</button>}
      <span className="espacio" />
      <button data-atras onClick={alCerrar}>Listo</button>
      {verVolumen && (
        <div className="globo volumenes">
          {lista.map((p) => (
            <label key={p.id}>
              <span>{p.nombre}</span>
              <input type="range" min="0" max="1" step="0.05" value={volumenDe(p.id)} onChange={(e) => cambiarVolumen(p.id, Number(e.target.value))} />
              <output>{Math.round(volumenDe(p.id) * 100)}</output>
            </label>
          ))}
        </div>
      )}
    </section>
  )
}
