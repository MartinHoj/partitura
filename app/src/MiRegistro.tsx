import { useEffect, useRef, useState } from 'react'
import { Sostenida } from './afinacion'
import { Falla } from './Falla'
import { leerCostumbre } from './miParte'
import { seguirAltura } from './microfono'
import { NOTAS } from './musica'
import { esRegistro, MAS_AGUDA, MAS_GRAVE, VOCES, type Registro } from './registro'
import { Diapason } from './sonidos'
import { useDialogo } from './useDialogo'

const DO_CENTRAL = 60
const TECLA = 10
const esNegra = (altura: number) => /[♯♭]/.test(NOTAS[altura % 12]!)
const TECLAS = Array.from({ length: MAS_AGUDA - MAS_GRAVE + 1 }, (_, i) => MAS_GRAVE + i)
const BLANCAS = TECLAS.filter((a) => !esNegra(a))
const lugar = (altura: number) => (esNegra(altura) ? (BLANCAS.indexOf(altura - 1) + 1) * TECLA - 3 : BLANCAS.indexOf(altura) * TECLA)

/** Dónde queda en un piano: el nombre de la nota no dice en qué octava está. */
function Piano({ grave, aguda }: Registro) {
  const dentro = (a: number) => (a >= grave && a <= aguda ? 'dentro' : undefined)
  const centro = lugar(DO_CENTRAL) + TECLA / 2
  return (
    <svg className="piano" viewBox={`0 0 ${BLANCAS.length * TECLA} 62`} aria-hidden="true">
      {BLANCAS.map((a) => <rect key={a} className={dentro(a)} x={lugar(a)} y="0" width={TECLA} height="42" />)}
      {TECLAS.filter(esNegra).map((a) => <rect key={a} className={`negra ${dentro(a) ?? ''}`} x={lugar(a)} y="0" width="6" height="26" />)}
      <circle cx={centro} cy="35" r="2.4" />
      <text x={centro} y="57" textAnchor="middle">Do central</text>
    </svg>
  )
}

/** De la nota más grave a la más aguda que canta cómodo. */
export function MiRegistro({ registro, alCerrar }: { registro?: Registro; alCerrar: (r?: Registro) => void }) {
  const dialogo = useDialogo()
  const [elegido, setElegido] = useState(() => registro ?? VOCES.find((v) => new RegExp(v.nombre, 'i').test(leerCostumbre().nombre ?? ''))?.registro)
  const actual = useRef(elegido)
  actual.current = elegido
  const listo = useRef<Registro>(undefined)
  const diapason = useRef<Diapason>(undefined)

  useEffect(() => {
    const d = (diapason.current = new Diapason())
    return () => d.cerrar()
  }, [])

  /** Cuál de los dos extremos está cantando. */
  const [cantando, setCantando] = useState<keyof Registro>()
  const [aviso, setAviso] = useState<string>()
  const [error, setError] = useState<unknown>()
  const corte = useRef<AbortController>(undefined)
  useEffect(() => () => corte.current?.abort(), [])

  function dar(altura: number) {
    corte.current?.abort()
    void diapason.current?.dar([altura])
  }
  async function cantar(cual: keyof Registro) {
    corte.current?.abort()
    const este = (corte.current = new AbortController())
    void diapason.current?.dar([]) // Si estaba sonando una nota, el micrófono la oiría.
    setCantando(cual)
    setAviso(undefined)
    setError(undefined)
    const sostenida = new Sostenida()
    let nota: number | undefined
    try {
      await seguirAltura((hora, altura) => {
        nota ??= sostenida.mover(hora, altura)
        if (nota !== undefined) este.abort()
      }, este.signal)
    } catch (e) {
      if (corte.current === este && !este.signal.aborted) setError(e)
    }
    if (corte.current !== este) return
    setCantando(undefined)
    if (nota === undefined) return
    const nuevo: Registro = { ...actual.current!, [cual]: nota }
    if (!esRegistro(nuevo)) return setAviso(`Se oyó un ${NOTAS[nota % 12]} que no sirve para la más ${cual}. Probá de nuevo.`)
    setElegido(nuevo)
    setAviso(`La más ${cual} quedó en ${NOTAS[nota % 12]}.`)
  }

  function mover(cual: keyof Registro, paso: -1 | 1) {
    const nuevo: Registro = { ...elegido!, [cual]: elegido![cual] + paso }
    setElegido(nuevo)
    dar(nuevo[cual])
  }
  const puede = (cual: keyof Registro, paso: -1 | 1) => esRegistro({ ...elegido!, [cual]: elegido![cual] + paso })
  const extremo = (cual: keyof Registro, titulo: string) => (
    <div className="fila extremo">
      <span>{titulo}</span>
      <div className="grupo">
        <button aria-label={`Más grave: ${titulo}`} disabled={!puede(cual, -1)} onClick={() => mover(cual, -1)}>−</button>
        <button className="nota" aria-label={`Escuchar ${NOTAS[elegido![cual] % 12]}`} onClick={() => dar(elegido![cual])}>♪ {NOTAS[elegido![cual] % 12]}</button>
        <button aria-label={`Más aguda: ${titulo}`} disabled={!puede(cual, 1)} onClick={() => mover(cual, 1)}>+</button>
      </div>
      <button className="canta" aria-pressed={cantando === cual} aria-label={`${cantando === cual ? 'Dejar de escuchar' : 'Cantarla'}: ${titulo}`} onClick={() => (cantando === cual ? corte.current?.abort() : void cantar(cual))}>Cantarla</button>
    </div>
  )

  return (
    <dialog ref={dialogo} tabIndex={-1} aria-label="Mi registro" onClose={() => alCerrar(listo.current)}>
      <div className="confirmar">
        <h2>Tu registro</h2>
        <p>De la nota más grave a la más aguda que cantás cómodo. Empezá por tu voz y después ajustá cada extremo.</p>
        <div className="opciones" role="group" aria-label="Tu voz">
          {VOCES.map((v) => (
            <button key={v.nombre} aria-pressed={elegido?.grave === v.registro.grave && elegido.aguda === v.registro.aguda} onClick={() => setElegido(v.registro)}>{v.nombre}</button>
          ))}
        </div>
        {elegido && (
          <>
            <Piano {...elegido} />
            {extremo('grave', 'La más grave')}
            {extremo('aguda', 'La más aguda')}
            <p role="status">{cantando ? `Cantá la nota más ${cantando} que te quede cómoda, y sostenela un segundo…` : aviso ?? 'Tocá una nota para escucharla. Con “Cantarla”, la app la toma de tu voz.'}</p>
            {error !== undefined && <Falla error={error} />}
          </>
        )}
        <div className="fila">
          <span className="espacio" />
          <button onClick={() => dialogo.current!.close()}>Cancelar</button>
          <button className="principal" disabled={!elegido} onClick={() => { listo.current = elegido; dialogo.current!.close() }}>Listo</button>
        </div>
      </div>
    </dialog>
  )
}
