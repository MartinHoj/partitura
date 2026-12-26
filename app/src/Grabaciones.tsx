import { useEffect, useRef, useState } from 'react'
import { guardarAtraso, leerAtraso, medirAtraso, type PorDonde } from './atraso'
import * as datos from './datos'
import type { Grabacion, Obra } from './datos'
import { Falla } from './Falla'
import { pedirMicrofono, soltarMicrofono } from './grabador'
import { nombrarSemitonos } from './Lector'
import { crearSalida } from './salida'
import { porDondeSuena } from './salidasDeSonido'
import { limpiarNombre } from './texto'
import { exportarVoz, hayLugar } from './toma'
import { alcance } from './voz'

const dos = (n: number) => String(n).padStart(2, '0')
export const minutos = (s: number) => `${Math.floor(s / 60)}:${dos(Math.floor(s % 60))}`

export function cuando(momento: number, ahora = new Date()): string {
  const d = new Date(momento)
  const hora = `${dos(d.getHours())}:${dos(d.getMinutes())}`
  const dias = Math.round((new Date(ahora).setHours(0, 0, 0, 0) - new Date(momento).setHours(0, 0, 0, 0)) / 86_400_000)
  if (dias === 0) return `Hoy, ${hora}`
  if (dias === 1) return `Ayer, ${hora}`
  return `${d.getDate()}/${d.getMonth() + 1}${d.getFullYear() === ahora.getFullYear() ? '' : `/${d.getFullYear()}`}, ${hora}`
}

interface Props {
  obra: Obra
  /** Qué va a sonar, por ejemplo «del compás 5 al 8». Falta si no hay acompañamiento. */
  suena?: string
  aviso?: string
  alGrabar: (microfono: MediaStream, porDonde: PorDonde | undefined) => void
  alOir: (g: Grabacion) => void
  alCerrar: () => void
}

/** Lo que se grabó de una obra, y grabar de nuevo. */
export function Grabaciones({ obra, suena, aviso, alGrabar, alOir, alCerrar }: Props) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const [lista, setLista] = useState<Grabacion[]>()
  const [borrando, setBorrando] = useState<Grabacion>()
  const [ocupada, setOcupada] = useState<string>()
  const [error, setError] = useState<unknown>()
  const [mensaje, setMensaje] = useState(aviso)
  const [porDonde, setPorDonde] = useState<PorDonde>()
  const [midiendo, setMidiendo] = useState(false)
  const medido = leerAtraso(porDonde ?? 'parlante')
  /** El botón Atrás cierra el cuadro aunque haya algo en marcha. */
  const corte = useRef<AbortController>(undefined)

  const leer = () => datos.listarGrabaciones(obra.id).then(setLista, () => setError(new Error('No se pudieron leer las grabaciones.')))
  useEffect(() => {
    if (!dialogo.current!.open) dialogo.current!.showModal()
    dialogo.current!.focus()
    void leer()
    const { signal } = (corte.current = new AbortController())
    const mirar = () => void porDondeSuena().then((p) => signal.aborted || setPorDonde(p), () => undefined)
    mirar()
    const reloj = setInterval(mirar, 1500) // Los auriculares se pueden conectar con esto abierto.
    return () => {
      clearInterval(reloj)
      corte.current!.abort()
    }
  }, [])

  async function intentar(tarea: () => Promise<void>, haciendo = '…') {
    setOcupada(haciendo)
    setError(undefined)
    setMensaje(undefined)
    try {
      await tarea()
    } catch (e) {
      setError(e)
    }
    setOcupada(undefined)
  }

  const grabar = () => intentar(async () => {
    if (!(await hayLugar())) throw new Error('Queda muy poco espacio en el dispositivo. Borrá algo antes de grabar.')
    const { signal } = corte.current!
    const microfono = await pedirMicrofono()
    if (signal.aborted) soltarMicrofono(microfono)
    else alGrabar(microfono, porDonde)
  }, 'Abriendo el micrófono…')

  const medir = () => intentar(async () => {
    const { signal } = corte.current!
    const microfono = await pedirMicrofono()
    try {
      const a = await medirAtraso(microfono, (p) => setOcupada(`Midiendo… ${Math.round(p * 100)} %`), signal)
      if (!a) throw new Error('No se oyeron bien los golpes. Subí el volumen, buscá un lugar silencioso y probá de nuevo.')
      guardarAtraso(porDonde ?? 'parlante', a)
      setMidiendo(false)
      setMensaje('Quedó medido. Ya podés grabar.')
    } finally {
      soltarMicrofono(microfono)
    }
  }, 'Midiendo…')

  const enviar = (g: Grabacion) => intentar(async () => {
    const d = new Date(g.creada)
    const fecha = `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())} ${dos(d.getHours())}.${dos(d.getMinutes())}`
    const salida = await crearSalida(`${limpiarNombre(obra.titulo)} ${fecha}.${g.formato === 'aac' ? 'aac' : 'wav'}`, g.formato === 'aac' ? 'audio/aac' : 'audio/wav', { soloEnviar: true })
    try {
      await exportarVoz(g, salida.escribir)
      const guardado = await salida.terminar()
      if (guardado.lugar) setMensaje(`Quedó en ${guardado.lugar}.`)
      await guardado.compartir?.()
    } catch (e) {
      await salida.descartar()
      throw e
    }
  }, 'Preparando…')

  const nombrar = (g: Grabacion) => {
    const { desde, hasta } = alcance(g)
    const m = g.musica
    return [minutos((hasta - desde) / (m?.velocidad ?? 1)), ...(m ? [`desde el compás ${m.compas.slice(1)}`, m.semitonos && nombrarSemitonos(m.semitonos), `♩\u00a0=\u00a0${m.pulso}`] : ['sin acompañamiento'])].filter(Boolean).join(' · ')
  }

  return (
    <dialog ref={dialogo} tabIndex={-1} aria-label="Grabaciones" onClose={alCerrar}>
      <div className="confirmar">
        {borrando ? (
          <>
            <p>¿Borrar la grabación de {cuando(borrando.creada).toLowerCase()}? No se puede deshacer.</p>
            <div className="fila">
              <span className="espacio" />
              <button onClick={() => setBorrando(undefined)}>Conservar</button>
              <button className="peligro" onClick={() => void intentar(async () => { await datos.borrarGrabacion(borrando.id); setBorrando(undefined); await leer() })}>Borrar</button>
            </div>
          </>
        ) : midiendo ? (
          <>
            <h2>Medir el atraso</h2>
            <p>Entre que suena la música y se graba tu voz, el dispositivo tarda un poco. Se mide una sola vez, para que al escucharte queden juntas.</p>
            <p>{porDonde === 'cable' ? 'Acercá un auricular al micrófono del dispositivo, con el volumen alto.' : 'Subí el volumen del dispositivo y no hagas ruido.'} Van a sonar unos golpes durante diez segundos.</p>
            {ocupada && <p role="status">{ocupada}</p>}
            {error !== undefined && <Falla error={error} />}
            <div className="fila">
              <span className="espacio" />
              <button disabled={!!ocupada} onClick={() => void grabar()}>Grabar sin medir</button>
              <button className="principal" disabled={!!ocupada} onClick={() => void medir()}>Medir</button>
            </div>
          </>
        ) : (
          <>
            <h2>Grabarse</h2>
            <p>{suena ? `Suena un compás de golpes y después la música, ${suena}.` : 'Graba tu voz sola. En la versión digital también suena el acompañamiento.'}</p>
            {suena && porDonde !== 'cable' && (
              <p className="consejo">{porDonde === 'bluetooth'
                ? 'Los auriculares Bluetooth atrasan mucho el sonido. Usá unos con cable.'
                : 'Usá auriculares con cable. Sin ellos, el micrófono también graba el acompañamiento.'}</p>
            )}
            {mensaje && <p role="status">{mensaje}</p>}
            {ocupada && <p role="status">{ocupada}</p>}
            {error !== undefined && <Falla error={error} />}
            <div className="fila">
              <button className="principal" disabled={!!ocupada} onClick={() => (suena && !medido ? setMidiendo(true) : void grabar())}><i className="senal" />Grabar</button>
              {suena && medido && <button disabled={!!ocupada} onClick={() => setMidiendo(true)}>Medir de nuevo</button>}
              <span className="espacio" />
              <button disabled={!!ocupada} onClick={() => dialogo.current!.close()}>Cerrar</button>
            </div>
            {!!lista?.length && (
              <ul className="obras grabaciones">
                {lista.map((g) => (
                  <li key={g.id}>
                    <button className="obra" disabled={!!ocupada} onClick={() => alOir(g)}><strong>▶ {cuando(g.creada)}</strong><span>{nombrar(g)}</span></button>
                    <button disabled={!!ocupada} aria-label={`Enviar la de ${cuando(g.creada)}`} onClick={() => void enviar(g)}>Enviar</button>
                    <button className="peligro" disabled={!!ocupada} aria-label={`Borrar la de ${cuando(g.creada)}`} onClick={() => setBorrando(g)}>Borrar</button>
                  </li>
                ))}
              </ul>
            )}
            <p className="tenue">Las grabaciones quedan solo en este dispositivo y no entran en las copias.</p>
          </>
        )}
      </div>
    </dialog>
  )
}
