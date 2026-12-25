import { useEffect, useMemo, useState } from 'react'
import type { Lectura } from './datos'
import { miParteDe } from './miParte'
import { MiRegistro } from './MiRegistro'
import { leerComoSuena } from './musica'
import { correrArmadura, leerPartes, leerTonalidad, nombrarTonalidad } from './partes'
import { notasDe, sugerir, type NotaCantada, type Registro, type Sugerencia } from './registro'

/** Las notas que canta, y con qué tono se leyeron. */
export interface Cantadas { notas: NotaCantada[]; semitonos: number }

/** Lee lo que canta después de mostrar la partitura, para no demorarla. Sin su parte elegida, no se sabe. */
export function useCantadas(musicxml: string | undefined, lectura: Lectura, hacenFalta: boolean): Cantadas | undefined {
  const [cantadas, setCantadas] = useState<Cantadas>()
  const { semitonos, partes, ocultos, miParte } = lectura
  useEffect(() => {
    if (!musicxml || !hacenFalta) return setCantadas(undefined)
    // Al tocar + o − varias veces seguidas, se calcula una sola vez.
    const reloj = setTimeout(() => {
      const lista = leerPartes(musicxml)
      const mia = miParteDe(lectura)
      const id = lista.length === 1 ? lista[0]!.id : lista.find((p) => p.id === mia.id)?.id
      setCantadas(id ? { notas: notasDe(leerComoSuena(musicxml, lectura), { ...mia, id }), semitonos } : undefined)
    }, cantadas ? 300 : 60)
    return () => clearTimeout(reloj)
  }, [musicxml, hacenFalta, semitonos, partes, ocultos, miParte])
  return cantadas
}

const contar = (n: number, una: string, varias: string) => (n === 1 ? `1 ${una}` : `${n} ${varias}`)

export function explicar({ grave, aguda, porAbajo, porEncima, mover, quedan }: Sugerencia): string {
  const va = grave.altura === aguda.altura ? `Tu parte es toda en ${grave.nombre}.` : `Tu parte va de ${grave.nombre} a ${aguda.nombre}.`
  if (!porAbajo && !porEncima) return `${va} Entra en tu registro.`
  const cuantas = `${contar(porEncima || porAbajo, 'nota queda', 'notas quedan')} por ${porEncima ? 'encima' : 'debajo'} de tu registro${porEncima && porAbajo ? ` y ${porAbajo} por debajo` : ''}.`
  return `${va} ${cuantas}${mover ? (quedan ? ` En otro tono ${quedan === 1 ? 'quedaría 1' : `quedarían ${quedan}`}.` : '') : ' No hay otro tono que te quede mejor.'}`
}

export const nombrarCambio = (mover: number) =>
  `${Math.abs(mover) === 12 ? 'una octava' : contar(Math.abs(mover), 'semitono', 'semitonos')} más ${mover < 0 ? 'abajo' : 'arriba'}`

/** Desde acá, más que el tono, seguramente está mal la octava. */
const DEMASIADO = 9

interface Props {
  musicxml: string
  lectura: Lectura
  alLeer: (cambio: Partial<Lectura>) => void
  cantadas?: Cantadas
  registro?: Registro
  alMarcar: (r: Registro) => void
}

/** Si la obra entra en su registro, y en qué tono le quedaría mejor. */
export function ComoTeQueda({ musicxml, lectura, alLeer, cantadas, registro, alMarcar }: Props) {
  const [marcando, setMarcando] = useState(false)
  const tonalidad = useMemo(() => leerTonalidad(musicxml), [musicxml])
  const sinParte = useMemo(() => leerPartes(musicxml).length > 1, [musicxml]) && !miParteDe(lectura).id
  const alteraciones = (tono: number) => Math.abs(tonalidad.quintas + correrArmadura(tonalidad.quintas, tono))
  const s = useMemo(
    () => registro && cantadas && sugerir(cantadas.notas, registro, cantadas.semitonos, (mover) => alteraciones(cantadas.semitonos + mover)),
    [registro, cantadas, tonalidad],
  )
  const afuera = s && (s.porAbajo > 0 || s.porEncima > 0 || s.rara)

  return (
    <div className="comoTeQueda">
      {!registro && <p>Si marcás tu registro, la app te dice en qué tono te queda cómoda cada obra.</p>}
      {registro && sinParte && <p>Elegí cuál es tu parte para saber si te queda cómoda.</p>}
      {registro && !sinParte && cantadas && !s && <p>Tu parte no tiene notas a la vista.</p>}
      {s && <p role="status">{explicar(s)}</p>}
      {s?.rara && <p>El {s.rara.nombre} del compás {s.rara.compas.slice(1)} está muy lejos de las demás notas y no se cuenta. Puede ser un error de la conversión.</p>}
      {s && Math.abs(s.mover) >= DEMASIADO && <p>Es mucho cambio. Si cantás en otra octava, elegila en “Mi parte”.</p>}
      <div className="fila">
        {!!s?.mover && (
          <button className="principal" onClick={() => alLeer({ semitonos: cantadas!.semitonos + s.mover })}>
            Probar {nombrarCambio(s.mover)} ({nombrarTonalidad(tonalidad, cantadas!.semitonos + s.mover)})
          </button>
        )}
        {(afuera || (s && lectura.conAfuera)) && <button aria-pressed={!!lectura.conAfuera} onClick={() => alLeer({ conAfuera: !lectura.conAfuera })}>Señalar las que quedan afuera</button>}
        <button onClick={() => setMarcando(true)}>{registro ? 'Mi registro' : 'Marcar mi registro'}</button>
      </div>
      {marcando && <MiRegistro registro={registro} alCerrar={(r) => { setMarcando(false); if (r) alMarcar(r) }} />}
    </div>
  )
}
