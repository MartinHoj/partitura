import { useEffect, useMemo, useRef, useState } from 'react'
import type { Lectura, MiParte } from './datos'
import { conVoz, guardarCostumbre, leerCostumbre, miParteDe, miVozEn } from './miParte'
import { buscarEntrada, leerComoSuena, NOTAS, type Musica } from './musica'
import { leerPartes, proponerVoz, tieneDosVoces, vocesDe } from './partes'
import { Diapason } from './sonidos'
import { useDialogo } from './useDialogo'

const DO_CENTRAL = 60
const VISIBLE = 6000
const LARGO = 500

interface Props {
  /** Sin partitura digital, la app no sabe qué nota es: se elige. */
  musicxml?: string
  /** El primer compás a la vista. */
  compas?: string
  lectura: Lectura
  alLeer: (cambio: Partial<Lectura>) => void
}

/** Un botón sobre la hoja que hace sonar la nota con la que entra su voz. Manteniéndolo apretado, el acorde. */
export function DarLaNota({ musicxml, compas = '', lectura, alLeer }: Props) {
  const { nota } = lectura
  const miParte = useMemo(() => miParteDe(lectura), [lectura.miParte])
  const partes = useMemo(() => (musicxml ? leerPartes(musicxml) : []), [musicxml])
  const voz = miVozEn(partes, miParte)
  const parte = voz?.parte
  const diapason = useRef<Diapason>(undefined)
  const leida = useRef<{ clave: string; musica: Musica }>(undefined)
  const [dada, setDada] = useState<string>()
  const [eligiendo, setEligiendo] = useState(false)
  const apretado = useRef<{ reloj: number; largo: boolean }>({ reloj: 0, largo: false })

  useEffect(() => {
    const d = (diapason.current = new Diapason())
    return () => d.cerrar()
  }, [])

  const clave = JSON.stringify([lectura.semitonos, lectura.partes, lectura.ocultos])
  function leer(): Musica {
    if (leida.current?.clave !== clave) leida.current = { clave, musica: leerComoSuena(musicxml!, lectura) }
    return leida.current.musica
  }

  // La prepara un rato después de mostrar la página, para que suene apenas se toca.
  useEffect(() => {
    leida.current = undefined
    if (!musicxml || !parte) return
    const reloj = setTimeout(leer, 2000)
    return () => clearTimeout(reloj)
  }, [musicxml, clave, parte])

  useEffect(() => {
    if (!dada) return
    const reloj = setTimeout(() => setDada(undefined), VISIBLE)
    return () => clearTimeout(reloj)
  }, [dada])

  useEffect(() => setDada(undefined), [compas])

  function sonar(alturas: number[], nombre: string) {
    void diapason.current!.dar(alturas)
    setDada(nombre)
  }

  function darElegida(n: number, mia = miParte) {
    sonar([n - (mia.octavaAbajo ? 12 : 0)], NOTAS[n % 12]!)
  }

  function dar(conAcorde: boolean, mia: MiParte = conVoz(miParte, voz)) {
    if (!musicxml) return nota === undefined ? setEligiendo(true) : darElegida(nota)
    if (!mia.id) return setEligiendo(true)
    const entrada = buscarEntrada(leer(), mia, compas)
    if (!entrada) return setDada('Tu parte no entra más')
    const altura = (s: typeof entrada.nota) => s.altura - (s === entrada.nota && mia.octavaAbajo ? 12 : 0)
    if (!conAcorde) return sonar([altura(entrada.nota)], entrada.nota.nombre)
    const alturas = [...new Set(entrada.acorde.map(altura))]
    sonar(alturas, [...new Set(entrada.acorde.map((s) => s.nombre))].join(' · '))
  }

  const soltar = () => clearTimeout(apretado.current.reloj)

  return (
    <div className="darLaNota" onClick={(e) => e.stopPropagation()}>
      <button
        aria-label="Dar la nota"
        onPointerDown={() => {
          soltar()
          apretado.current = { largo: false, reloj: window.setTimeout(() => { apretado.current.largo = true; dar(true) }, LARGO) }
        }}
        onPointerUp={soltar}
        onPointerCancel={soltar}
        onPointerLeave={soltar}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => {
          if (!apretado.current.largo) dar(false)
          apretado.current.largo = false
        }}
      >
        ♪
      </button>
      {dada && (
        <div className="dada">
          <output>{dada}</output>
          <button onClick={() => setEligiendo(true)}>Cambiar</button>
        </div>
      )}
      {eligiendo && (musicxml
        ? (
          <ElegirParte
            musicxml={musicxml}
            miParte={miParte}
            accion="Dar la nota"
            alCerrar={(mia) => {
              setEligiendo(false)
              if (!mia) return
              alLeer({ miParte: mia })
              dar(false, mia)
            }}
          />
        )
        : (
          <ElegirNota
            nota={nota}
            octavaAbajo={miParte.octavaAbajo}
            alElegir={(n) => { alLeer({ nota: n }); darElegida(n) }}
            alBajar={(octavaAbajo) => {
              guardarCostumbre({ octavaAbajo })
              alLeer({ miParte: { ...miParte, octavaAbajo } })
              if (nota !== undefined) darElegida(nota, { ...miParte, octavaAbajo })
            }}
            alCerrar={() => setEligiendo(false)}
          />
        ))}
    </div>
  )
}

const OCTAVA = 'Canto una octava más abajo'

interface PropsParte {
  musicxml: string
  miParte: MiParte
  /** Qué dice el botón que confirma. */
  accion: string
  /** Sin parte: se canceló. */
  alCerrar: (mia?: MiParte) => void
}

export function ElegirParte({ musicxml, miParte, accion, alCerrar }: PropsParte) {
  const dialogo = useDialogo()
  const partes = useMemo(() => leerPartes(musicxml), [musicxml])
  const voces = useMemo(() => vocesDe(partes), [partes])
  const [mia, setMia] = useState<MiParte>(() => conVoz(miParte, miVozEn(partes, miParte) ?? proponerVoz(musicxml, voces, leerCostumbre().nombre)))
  const voz = miVozEn(partes, mia)
  const elegida = useRef<MiParte>(undefined)
  const cambiar = (cambio: MiParte) => setMia((m) => ({ ...m, ...cambio }))
  /** De un instrumento, o de una voz que a veces se divide, falta saber cuál de las dos notas. */
  const dos = useMemo(() => !!voz && (voz.sedivide ?? (!voz.lugar && !voz.cuerda && tieneDosVoces(musicxml, voz.parte))), [musicxml, voz])

  return (
    <dialog ref={dialogo} tabIndex={-1} aria-label="Mi parte" onClose={() => alCerrar(elegida.current)}>
      <div className="confirmar">
        {voces.length > 1 && (
          <section>
            <h2>¿Cuál es tu parte?</h2>
            <div className="opciones" role="group" aria-label="Mi parte">
              {voces.map((v, i) => <button key={i} aria-pressed={v === voz} onClick={() => setMia((m) => conVoz({ ...m, abajo: undefined }, v))}>{v.nombre}</button>)}
            </div>
          </section>
        )}
        {dos && (
          <section>
            <h2>Si hay dos notas juntas</h2>
            <div className="opciones" role="group" aria-label="Si hay dos notas juntas">
              <button aria-pressed={!mia.abajo} onClick={() => cambiar({ abajo: undefined })}>Canto la de arriba</button>
              <button aria-pressed={!!mia.abajo} onClick={() => cambiar({ abajo: true })}>Canto la de abajo</button>
            </div>
          </section>
        )}
        <Octava elegida={mia.octavaAbajo} alCambiar={(octavaAbajo) => cambiar({ octavaAbajo })} />
        <div className="fila">
          <span className="espacio" />
          <button onClick={() => dialogo.current!.close()}>Cancelar</button>
          <button
            className="principal"
            onClick={() => {
              elegida.current = mia
              guardarCostumbre({ octavaAbajo: mia.octavaAbajo, ...(voces.length > 1 && { nombre: voz?.nombre }) })
              dialogo.current!.close()
            }}
          >
            {accion}
          </button>
        </div>
      </div>
    </dialog>
  )
}

function Octava({ elegida = false, alCambiar }: { elegida?: boolean; alCambiar: (si: boolean | undefined) => void }) {
  return (
    <section>
      <label className="tilde">
        <input type="checkbox" checked={elegida} onChange={(e) => alCambiar(e.target.checked || undefined)} />
        {OCTAVA}
      </label>
      <p>Para voces de hombre que leen en clave de sol.</p>
    </section>
  )
}

interface PropsNota {
  nota?: number
  octavaAbajo?: boolean
  alElegir: (nota: number) => void
  alBajar: (si: boolean | undefined) => void
  alCerrar: () => void
}

function ElegirNota({ nota, octavaAbajo, alElegir, alBajar, alCerrar }: PropsNota) {
  const dialogo = useDialogo()
  return (
    <dialog ref={dialogo} tabIndex={-1} aria-label="Qué nota" onClose={alCerrar}>
      <div className="confirmar">
        <section>
          <h2>¿Qué nota?</h2>
          <p>En un PDF la app no sabe con cuál entrás. Elegila una vez y queda guardada en esta obra.</p>
          <div className="notas" role="group" aria-label="Qué nota">
            {NOTAS.map((nombre, i) => <button key={nombre} aria-pressed={nota === DO_CENTRAL + i} onClick={() => alElegir(DO_CENTRAL + i)}>{nombre}</button>)}
          </div>
        </section>
        <Octava elegida={octavaAbajo} alCambiar={alBajar} />
        <div className="fila">
          <span className="espacio" />
          <button className="principal" onClick={() => dialogo.current!.close()}>Listo</button>
        </div>
      </div>
    </dialog>
  )
}
