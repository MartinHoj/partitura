import { useEffect, useMemo, useState } from 'react'
import { analizarVoz } from './analizarVoz'
import { Trabajando } from './Cargando'
import { describir, peores, type Resumen } from './comparar'
import { ElegirParte } from './DarLaNota'
import * as datos from './datos'
import type { Grabacion, Lectura } from './datos'
import { miParteDe } from './miParte'
import type { Musica } from './musica'
import { leerPartes } from './partes'

/** Una tendencia menor que esta no se nota. */
const SE_NOTA = 0.15

export function resumir({ oidas, esperadas, bien, tendencia, noSeParece }: Resumen): string {
  if (!esperadas) return 'En lo que grabaste, tu parte no canta.'
  if (oidas < esperadas * 0.3) return 'Tu voz casi no se oye. Probá más cerca del micrófono, o fijate en “Mi parte” si es la que cantaste.'
  if (noSeParece) return 'Lo que se grabó no se parece a tu parte. Puede ser que el micrófono haya oído la música, o que en “Mi parte” esté elegida otra.'
  const cuantas = bien === oidas ? (oidas === 1 ? 'La nota que se oyó quedó afinada.' : `Las ${oidas} notas que se oyeron quedaron afinadas.`) : `Quedaron afinadas ${bien} de ${oidas} notas.`
  return Math.abs(tendencia) < SE_NOTA ? cuantas : `${cuantas} En general cantaste un poco ${tendencia > 0 ? 'alto' : 'bajo'}.`
}

interface Props {
  musicxml: string
  musica: Musica
  grabacion: Grabacion
  lectura: Lectura
  alLeer: (cambio: Partial<Lectura>) => void
  /** Las notas para repasar, por su identificador. */
  alPintar: (notas: Set<string> | undefined) => void
  alIr: (lugar: number) => void
  alPracticar: (compas: string) => void
  /** Se puede esconder para ver la partitura, sin perder lo comparado. */
  hidden: boolean
}

/** Qué compases conviene repasar, según lo que se grabó. */
export function ResumenDeAfinacion({ musicxml, musica, grabacion, lectura, alLeer, alPintar, alIr, alPracticar, hidden }: Props) {
  const lista = useMemo(() => leerPartes(musicxml), [musicxml])
  const miParte = miParteDe(lectura)
  const id = lista.length === 1 ? lista[0]!.id : lista.find((p) => p.id === miParte.id)?.id
  const [resumen, setResumen] = useState<Resumen>()
  const aRepasar = resumen ? peores(resumen.compases) : []
  const [avance, setAvance] = useState(0)
  const [error, setError] = useState(false)
  const [eligiendo, setEligiendo] = useState(!id)

  useEffect(() => {
    if (!id) return
    const corte = new AbortController()
    setResumen(undefined)
    setError(false)
    analizarVoz(grabacion, musica, { ...miParte, id }, (n) => datos.leerTrozo(grabacion.id, n), setAvance, corte.signal).then(
      (r) => {
        if (corte.signal.aborted) return
        setResumen(r)
        alPintar(new Set(r.compases.flatMap((c) => c.mal.flatMap((n) => n.notas))))
      },
      () => corte.signal.aborted || setError(true),
    )
    return () => {
      corte.abort()
      alPintar(undefined)
    }
  }, [id, lectura.miParte, grabacion.ajuste, musica])

  return (
    <div className="globo resumen" hidden={hidden}>
      {!id && <p>Elegí cuál es tu parte para comparar lo que cantaste.</p>}
      {id && !resumen && !error && <Trabajando>Comparando con la partitura… {Math.round(avance * 100)} %</Trabajando>}
      {error && <p role="alert">No se pudo leer la grabación.</p>}
      {resumen && <p role="status">{resumir(resumen)}</p>}
      {resumen && resumen.oidas > 0 && !resumen.noSeParece && grabacion.porDonde !== 'cable' && grabacion.porDonde !== 'bluetooth' && <p className="consejo">Sin auriculares, el micrófono también oye la música: el resultado puede no ser el de tu voz.</p>}
      {!!resumen?.compases.length && (
        <ul className="obras">
          {aRepasar.map((c) => (
            <li key={c.inicio}>
              <button className="obra" onClick={() => alIr(c.inicio)}><strong>▶ Compás {c.compas.slice(1)}</strong><span>{describir(c.mal)}</span></button>
              <button aria-label={`Practicar el compás ${c.compas.slice(1)}`} onClick={() => alPracticar(c.compas)}>Practicar</button>
            </li>
          ))}
        </ul>
      )}
      {resumen && resumen.compases.length > aRepasar.length && <p>Hay {resumen.compases.length - aRepasar.length} más, con las notas pintadas en la partitura.</p>}
      {lista.length > 1 && <div className="fila"><button onClick={() => setEligiendo(true)}>Mi parte{id && `: ${lista.find((p) => p.id === id)!.nombre}`}</button></div>}
      {eligiendo && <ElegirParte musicxml={musicxml} miParte={miParte} accion="Listo" alCerrar={(m) => { setEligiendo(false); if (m) alLeer({ miParte: m }) }} />}
    </div>
  )
}
