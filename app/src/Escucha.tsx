import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react'
import type { Cuenta, Lectura, Sonido } from './datos'
import type { Eleccion } from './Lector'
import { leerComoSuena, type Pasada } from './musica'
import { compasALaVista, hastaDonde, leerPartes, silenciosJuntos } from './partes'
import { Reproductor, ubicarTramo } from './reproductor'

const CUENTAS: [Cuenta, string][] = [['no', 'No'], ['primera', 'Al empezar'], ['todas', 'En cada vuelta']]
const PULSO = { min: 30, max: 220, paso: 4 }
const nombrarCompas = (compas: string) => `Compás ${compas.slice(1)}`

export interface Mando {
  irA: (compas: string) => void
  /** Deja de sonar y dice en qué compás quedó. */
  parar?: () => string
}

interface Props {
  musicxml: string
  lectura: Lectura
  mando: Ref<Mando>
  alLeer: (cambio: Partial<Lectura>) => void
  /** El compás que suena, o ninguno. */
  alPasar: (compas: string | undefined) => void
  /** Mientras se elige qué repetir, tocar la música elige un compás. */
  eligiendo?: Eleccion
  alElegir: (e: Eleccion | undefined) => void
  alCerrar: () => void
}

/** Escucha la partitura tal como se ve, con volumen por parte. Una parte oculta también suena: sirve para cantar con el piano sin verlo. */
export function Escucha({ musicxml, lectura, mando, alLeer, alPasar, eligiendo, alElegir, alCerrar }: Props) {
  const { semitonos, ocultos, sonido = {} } = lectura
  const lista = useMemo(() => leerPartes(musicxml), [musicxml])
  // Mostrar u ocultar una parte no cambia lo que suena.
  const propios = JSON.stringify(lista.map((p) => lectura.partes?.[p.id]?.semitonos ?? 0))
  const musica = useMemo(() => leerComoSuena(musicxml, lectura), [musicxml, semitonos, propios, ocultos])

  const reproductor = useRef<Reproductor>(undefined)
  const [suena, setSuena] = useState(false)
  const [compas, setCompas] = useState(() => compasALaVista(lectura.compas || 'c1', ocultos))
  const [verVolumen, setVerVolumen] = useState(false)
  const pulso = sonido.pulso ?? Math.round(musica.pulso)
  const { tramo } = sonido
  const lugar = useMemo(() => tramo && ubicarTramo(musica.recorrido, tramo), [musica, `${tramo}`])
  const adentro = (p: Pasada) => !lugar || (p.inicio >= lugar.desde - 0.001 && p.inicio < lugar.hasta - 0.001)
  const principio = musica.recorrido.find(adentro)?.compas ?? 'c1'
  const cuenta = sonido.cuenta ?? (tramo ? 'primera' : 'no')
  const [aviso, setAviso] = useState<string>()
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

  useEffect(() => reproductor.current!.contar(cuenta), [cuenta, lista])
  useEffect(() => reproductor.current!.repetir(tramo), [`${tramo}`, lista])
  useEffect(() => reproductor.current!.cambiarMetronomo(sonido.metronomo ?? 0), [sonido.metronomo, lista])

  const cambiar = (cambio: Partial<Sonido>) => alLeer({ sonido: { ...sonido, ...cambio } })

  function irA(c: string) {
    if (eligiendo) return elegir(c)
    const r = reproductor.current!
    // Un compás fuera del tramo deja de repetir y sigue desde ahí.
    if (!musica.recorrido.some((p) => p.compas === c && adentro(p))) {
      r.repetir(undefined)
      cambiar({ tramo: undefined })
    }
    r.irA(c)
    setCompas(c)
    alPasar(c)
  }

  function elegir(c: string) {
    if (!eligiendo?.primero) return alElegir({ primero: c })
    alElegir(undefined)
    const dos = [eligiendo.primero, c]
    const juntos = silenciosJuntos(musicxml, ocultos)
    const nuevo: [number, number] = [Math.min(...dos.map((x) => Number(x.slice(1)))), Math.max(...dos.map((x) => hastaDonde(x, juntos)))]
    if (!ubicarTramo(musica.recorrido, nuevo)) return setAviso('Esos compases no suenan seguidos. Elegí otros.')
    cambiar({ tramo: nuevo })
    const r = reproductor.current!
    r.repetir(nuevo)
    r.contar(sonido.cuenta ?? 'primera')
    r.irA(`c${nuevo[0]}`)
    r.tocar(undefined, true)
    setSuena(true)
  }

  function alternarTramo() {
    setAviso(undefined)
    if (tramo) return cambiar({ tramo: undefined })
    reproductor.current!.pausar()
    setSuena(false)
    setVerVolumen(false)
    alElegir({})
  }
  useImperativeHandle(mando, () => ({
    irA,
    parar() {
      reproductor.current!.pausar()
      setSuena(false)
      return compas
    },
  }))

  function alternar() {
    const r = reproductor.current!
    if (r.activo) r.pausar()
    else r.tocar(undefined, true)
    setSuena(r.activo)
  }

  const cambiarPulso = (n: number) => cambiar({ pulso: Math.min(PULSO.max, Math.max(PULSO.min, n)) })
  const cambiarVolumen = (id: string, v: number) => cambiar({ volumen: { ...sonido.volumen, [id]: v } })

  if (eligiendo) {
    return (
      <div className="fila">
        <button data-atras onClick={() => alElegir(undefined)}>Cancelar</button>
        <p role="status">{eligiendo.primero ? `Desde el compás ${eligiendo.primero.slice(1)}. Ahora tocá el último.` : 'Tocá el primer compás que querés repetir.'}</p>
      </div>
    )
  }

  return (
    <section className="fila escucha" aria-label="Escuchar">
      <button className="principal" aria-label={suena ? 'Pausar' : 'Tocar'} onClick={alternar}>
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d={suena ? 'M4 3h4v14H4zM12 3h4v14h-4z' : 'M5 2.5v15L17 10z'} /></svg>
      </button>
      <button aria-label="Ir al principio" onClick={() => irA(principio)}>
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="M4 3h2.5v14H4zM17 3v14L7.5 10z" /></svg>
      </button>
      <span className="cual">{nombrarCompas(compas)}</span>
      <div className="grupo" role="group" aria-label="Velocidad">
        <button aria-label="Más lento" disabled={pulso <= PULSO.min} onClick={() => cambiarPulso(pulso - PULSO.paso)}>−</button>
        <output>♩ = {pulso}</output>
        <button aria-label="Más rápido" disabled={pulso >= PULSO.max} onClick={() => cambiarPulso(pulso + PULSO.paso)}>+</button>
      </div>
      <button aria-pressed={!!tramo} onClick={alternarTramo}>Repetir</button>
      <button aria-pressed={verVolumen} onClick={() => setVerVolumen((v) => !v)}>Volumen</button>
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
          <hr />
          <label>
            <span>Metrónomo</span>
            <input type="range" min="0" max="1" step="0.05" value={sonido.metronomo ?? 0} onChange={(e) => cambiar({ metronomo: Number(e.target.value) })} />
            <output>{Math.round((sonido.metronomo ?? 0) * 100)}</output>
          </label>
          <div className="linea">
            <span>Cuenta previa</span>
            <div className="grupo" role="group" aria-label="Cuenta previa">
              {CUENTAS.filter(([c]) => tramo || c !== 'todas').map(([c, nombre]) => (
                <button key={c} aria-pressed={cuenta === c || (c === 'primera' && cuenta === 'todas' && !tramo)} onClick={() => cambiar({ cuenta: c })}>{nombre}</button>
              ))}
            </div>
          </div>
        </div>
      )}
      {aviso && <p role="alert">{aviso}</p>}
    </section>
  )
}
