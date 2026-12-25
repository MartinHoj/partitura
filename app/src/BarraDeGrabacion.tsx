import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react'
import { guardarAjuste, type PorDonde } from './atraso'
import * as datos from './datos'
import type { Grabacion, Lectura } from './datos'
import type { Mando } from './Escucha'
import { minutos } from './Grabaciones'
import { leerComoSuena } from './musica'
import { leerPartes } from './partes'
import { Reproductor } from './reproductor'
import { ResumenDeAfinacion } from './ResumenDeAfinacion'
import { sinMusica, Toma } from './toma'
import { alcance, Voz } from './voz'

interface PropsGrabando {
  obraId: string
  musicxml?: string
  lectura: Lectura
  compas: string
  microfono: MediaStream
  porDonde?: PorDonde
  alPasar: (compas: string | undefined) => void
  alTerminar: (motivo?: string) => void
}

/** Lo que se ve mientras se graba. */
export function Grabando({ obraId, musicxml, lectura, compas, microfono, porDonde, alPasar, alTerminar }: PropsGrabando) {
  const toma = useRef<Toma>(undefined)
  const nivel = useRef<HTMLElement>(null)
  const [fase, setFase] = useState<'preparando' | 'grabando' | 'guardando'>('preparando')
  const [segundos, setSegundos] = useState(0)
  const salida = useRef({ alPasar, alTerminar })
  salida.current = { alPasar, alTerminar }

  useEffect(() => {
    let vigente = true
    let reloj = 0
    // Recién en el turno siguiente: en desarrollo, React monta dos veces y la primera soltaría el micrófono.
    const inicio = window.setTimeout(() => {
      const t = new Toma({
        obraId, lectura, microfono, porDonde,
        acompanamiento: musicxml ? { musica: leerComoSuena(musicxml, lectura), partes: leerPartes(musicxml), compas } : undefined,
        alPasar: (c) => vigente && salida.current.alPasar(c),
        alEmpezar: () => vigente && setFase('grabando'),
        alTerminar: (g, motivo) => vigente && salida.current.alTerminar(motivo ? `${motivo} ${g ? 'Quedó guardado lo que habías grabado.' : ''}`.trim() : g ? undefined : 'Fue muy corta: no se guardó.'),
      })
      toma.current = t
      reloj = window.setInterval(() => {
        setSegundos(Math.floor(t.segundos))
        nivel.current?.style.setProperty('--nivel', String(Math.min(1, Math.sqrt(t.nivel))))
      }, 100)
    })
    return () => {
      vigente = false
      clearTimeout(inicio)
      clearInterval(reloj)
      void toma.current?.terminar(0)
      salida.current.alPasar(undefined)
    }
  }, [])

  function terminar() {
    setFase('guardando')
    void toma.current?.terminar()
  }

  return (
    <section className="fila escucha" aria-label="Grabando">
      <span role="status" className="grabando"><i className="senal" />{fase === 'preparando' ? 'Preparando…' : fase === 'guardando' ? 'Guardando…' : 'Grabando'}</span>
      <output>{minutos(segundos)}</output>
      <i ref={nivel} className="nivel" aria-hidden="true" />
      <button className="principal" data-atras disabled={fase === 'guardando'} onClick={terminar}>Terminar</button>
    </section>
  )
}

const PASO = 0.02
const MAX_AJUSTE = 0.5

interface PropsOir {
  musicxml?: string
  grabacion: Grabacion
  mando: Ref<Mando>
  lectura: Lectura
  alLeer: (cambio: Partial<Lectura>) => void
  alPasar: (compas: string | undefined) => void
  alPintar: (notas: Set<string> | undefined) => void
  alPracticar: (compas: string) => void
  alCerrar: () => void
}

/** Escuchar una grabación con el acompañamiento con el que se cantó. */
export function OirGrabacion({ musicxml, grabacion, mando, lectura, alLeer, alPasar, alPintar, alPracticar, alCerrar }: PropsOir) {
  const [g, setG] = useState(grabacion)
  const [suena, setSuena] = useState(false)
  const [verVolumen, setVerVolumen] = useState(false)
  /** Sin abrir todavía, no se compara nada. */
  const [resumen, setResumen] = useState<'abierto' | 'escondido'>()
  const [volumen, setVolumen] = useState({ voz: 1, conjunto: 0.7 })
  const { desde, hasta } = alcance(g)
  const [lugar, setLugar] = useState(desde)
  const moviendo = useRef(false)
  const partes = useRef<{ r: Reproductor; voz: Voz }>(undefined)
  const pasar = useRef(alPasar)
  pasar.current = alPasar
  const conMusica = g.musica && musicxml
  const musica = useMemo(() => (conMusica ? leerComoSuena(musicxml, g.musica!) : sinMusica(hasta)), [musicxml])

  useEffect(() => {
    const r = new Reproductor(musica, {
      partes: conMusica ? leerPartes(musicxml) : [],
      alPasar(c) {
        pasar.current(c)
        if (c || (r.activo)) return
        setSuena(false)
        setLugar(desde)
      },
    })
    const voz = new Voz(r.audio, g, (n) => datos.leerTrozo(g.id, n))
    r.acompanante = voz
    r.limitar(desde, hasta)
    r.cambiarVelocidad(g.musica?.velocidad ?? 1)
    for (const [parte, v] of Object.entries(g.musica?.volumen ?? {})) r.cambiarVolumen(parte, v)
    partes.current = { r, voz }
    let vigente = true
    void Promise.all([voz.preparar(desde).catch(() => undefined), r.listo]).then(() => {
      if (!vigente || document.visibilityState !== 'visible') return
      r.tocar()
      setSuena(true)
    })
    const reloj = setInterval(() => !moviendo.current && setLugar(r.posicion), 200)
    const alSalir = () => {
      if (document.visibilityState === 'visible' || !r.activo) return
      r.pausar()
      setSuena(false)
    }
    document.addEventListener('visibilitychange', alSalir)
    return () => {
      vigente = false
      clearInterval(reloj)
      document.removeEventListener('visibilitychange', alSalir)
      r.cerrar()
      pasar.current(undefined)
    }
  }, [musica])

  useEffect(() => {
    partes.current!.voz.cambiarVolumen(volumen.voz)
    partes.current!.r.cambiarConjunto(volumen.conjunto)
  }, [volumen, musica])

  async function irA(donde: number) {
    const { r, voz } = partes.current!
    setLugar(donde)
    await voz.preparar(donde).catch(() => undefined)
    r.saltar(donde)
  }

  useImperativeHandle(mando, () => ({
    irA(compas) {
      const lugares = musica.recorrido.filter((p) => p.compas === compas && p.inicio >= desde - 0.001 && p.inicio < hasta - 0.05)
      const cerca = lugares.toSorted((a, b) => Math.abs(a.inicio - lugar) - Math.abs(b.inicio - lugar))[0]
      if (!cerca) return
      alPasar(compas)
      void irA(cerca.inicio)
    },
  }))

  function alternar() {
    const { r } = partes.current!
    if (r.activo) r.pausar()
    else r.tocar()
    setSuena(r.activo)
  }

  /** Positivo: la voz suena antes. */
  function correr(cuanto: number) {
    const ajuste = Math.round(Math.max(-MAX_AJUSTE, Math.min(MAX_AJUSTE, g.ajuste + cuanto)) * 100) / 100
    const nueva = { ...g, ajuste }
    setG(nueva)
    const { r, voz } = partes.current!
    voz.grabacion = nueva
    if (r.activo) r.saltar(r.posicion)
    guardarAjuste(ajuste)
    void datos.guardarGrabacion(nueva).catch(() => undefined)
  }

  const velocidad = g.musica?.velocidad ?? 1
  const tiempo = (donde: number) => minutos(Math.max(0, donde - desde) / velocidad)
  const soltar = () => {
    if (!moviendo.current) return
    moviendo.current = false
    void irA(lugar)
  }

  return (
    <section className="fila escucha" aria-label="Escuchar la grabación">
      <button className="principal" aria-label={suena ? 'Pausar' : 'Tocar'} onClick={alternar}>
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d={suena ? 'M4 3h4v14H4zM12 3h4v14h-4z' : 'M5 2.5v15L17 10z'} /></svg>
      </button>
      <input
        className="lugar" type="range" aria-label="Por dónde va" aria-valuetext={tiempo(lugar)} min={desde} max={hasta} step="0.1" value={lugar}
        onChange={(e) => { moviendo.current = true; setLugar(Number(e.target.value)) }} onPointerUp={soltar} onKeyUp={soltar} onBlur={soltar}
      />
      <output className="tiempo">{tiempo(lugar)} / {tiempo(hasta)}</output>
      {conMusica && <button aria-pressed={resumen === 'abierto'} onClick={() => { setVerVolumen(false); setResumen(resumen === 'abierto' ? 'escondido' : 'abierto') }}>Afinación</button>}
      <button aria-pressed={verVolumen} onClick={() => { setVerVolumen((v) => !v); setResumen((r) => r && 'escondido') }}>Volumen</button>
      <button data-atras onClick={alCerrar}>Listo</button>
      {conMusica && resumen && (
        <ResumenDeAfinacion
          musicxml={musicxml} musica={musica} grabacion={g} lectura={lectura} alLeer={alLeer} alPintar={alPintar} alPracticar={alPracticar} hidden={resumen === 'escondido'}
          alIr={(donde) => { setResumen('escondido'); void irA(Math.max(desde, donde - 0.001)).then(() => { if (!partes.current?.r.activo) alternar() }) }}
        />
      )}
      {verVolumen && (
        <div className="globo volumenes">
          <label>
            <span>Tu voz</span>
            <input type="range" min="0" max="1" step="0.05" value={volumen.voz} onChange={(e) => setVolumen({ ...volumen, voz: Number(e.target.value) })} />
            <output>{Math.round(volumen.voz * 100)}</output>
          </label>
          {conMusica && (
            <>
              <label>
                <span>Música</span>
                <input type="range" min="0" max="1" step="0.05" value={volumen.conjunto} onChange={(e) => setVolumen({ ...volumen, conjunto: Number(e.target.value) })} />
                <output>{Math.round(volumen.conjunto * 100)}</output>
              </label>
              <hr />
              <div className="linea">
                <span>Correr la voz</span>
                <div className="grupo" role="group" aria-label="Correr la voz">
                  <button disabled={g.ajuste >= MAX_AJUSTE} onClick={() => correr(PASO)}>Antes</button>
                  <output>{`${g.ajuste > 0 ? '−' : g.ajuste < 0 ? '+' : ''}${Math.abs(g.ajuste).toFixed(2).replace('.', ',')} s`}</output>
                  <button disabled={g.ajuste <= -MAX_AJUSTE} onClick={() => correr(-PASO)}>Después</button>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  )
}
