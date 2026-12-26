import { useMemo, useState } from 'react'
import { ComoTeQueda, type Cantadas } from './ComoTeQueda'
import { ElegirParte } from './DarLaNota'
import type { AjusteDeParte, Lectura } from './datos'
import { MAX_SEMITONOS, nombrarSemitonos } from './Lector'
import { miParteDe, miVozEn } from './miParte'
import { leerPartes, leerTonalidad, nombrarTonalidad, vocesDe } from './partes'
import type { Registro } from './registro'

const QUIETA: AjusteDeParte = { semitonos: 0, oculta: false }
/** Las doce tonalidades, de seis semitonos abajo a cinco arriba. */
const TONOS = Array.from({ length: 12 }, (_, i) => i - 6)
const enLaOctava = (n: number) => ((((n + 6) % 12) + 12) % 12) - 6

interface Props {
  musicxml: string
  lectura: Lectura
  alLeer: (cambio: Partial<Lectura>) => void
  alOcultarCompases: () => void
  alNombrar: () => void
  alSacarPartichella: () => void
  cantadas?: Cantadas
  registro?: Registro
  alMarcar: (r: Registro) => void
}

/** Mueve toda la obra o una sola parte, y elige qué partes se ven. */
export function PanelDePartes({ musicxml, lectura, alLeer, alOcultarCompases, alNombrar, alSacarPartichella, ...voz }: Props) {
  const lista = useMemo(() => leerPartes(musicxml), [musicxml])
  const tonalidad = useMemo(() => leerTonalidad(musicxml), [musicxml])
  const { semitonos, partes = {}, ocultos = [] } = lectura
  const miParte = miParteDe(lectura)
  const [eligiendo, setEligiendo] = useState(false)
  const voces = vocesDe(lista)
  const mia = voces.length > 1 ? miVozEn(lista, miParte)?.nombre : ''
  const de = (id: string) => partes[id] ?? QUIETA
  const aLaVista = lista.filter((p) => !de(p.id).oculta)
  const cambiar = (id: string, cambio: Partial<AjusteDeParte>) => alLeer({ partes: { ...partes, [id]: { ...de(id), ...cambio } } })
  const sueltas = aLaVista.filter((p) => de(p.id).semitonos % 12)
  const chocan = new Set(aLaVista.map((p) => enLaOctava(de(p.id).semitonos))).size > 1

  return (
    <section className="partes" aria-label="Tono y partes">
      <div className="fila">
        <strong>Toda la obra</strong>
        <label>
          <span className="oculto">Tonalidad</span>
          <select value={enLaOctava(semitonos)} onChange={(e) => alLeer({ semitonos: semitonos - enLaOctava(semitonos) + Number(e.target.value) })}>
            {TONOS.map((n) => <option key={n} value={n}>{nombrarTonalidad(tonalidad, n)}{n === 0 ? ' (original)' : ''}</option>)}
          </select>
        </label>
        <Mover nombre="toda la obra" valor={semitonos} alCambiar={(n) => alLeer({ semitonos: n })} />
      </div>
      {lista.length > 1 && lista.map((p) => {
        const { oculta, semitonos: propios } = de(p.id)
        return (
          <div className="fila" key={p.id}>
            <button
              className="ver"
              aria-pressed={!oculta}
              disabled={!oculta && aLaVista.length === 1}
              onClick={() => cambiar(p.id, { oculta: !oculta })}
            >
              {p.nombre}: {oculta ? 'oculta' : 'a la vista'}
            </button>
            {!oculta && <Mover nombre={p.nombre} valor={propios} alCambiar={(n) => cambiar(p.id, { semitonos: n })} />}
          </div>
        )
      })}
      {chocan && (
        <p role="alert">
          {sueltas.map((p) => p.nombre).join(' y ')} {sueltas.length > 1 ? 'quedan' : 'queda'} en otra tonalidad que el resto. Para que suenen juntas, movela por octavas.
        </p>
      )}
      <div className="fila">
        <button onClick={() => setEligiendo(true)}>Mi parte{mia && `: ${mia}`}{miParte.octavaAbajo && ', octava abajo'}</button>
        <button onClick={alNombrar}>Nombres de las voces</button>
        {voces.length > 1 && <button onClick={alSacarPartichella}>Partichella</button>}
        <button onClick={alOcultarCompases}>Ocultar compases</button>
        {ocultos.map(([a, b], i) => (
          <button key={a} onClick={() => alLeer({ ocultos: ocultos.filter((_, j) => j !== i) })}>Mostrar {a === b ? `el ${a}` : `${a}–${b}`}</button>
        ))}
      </div>
      <ComoTeQueda musicxml={musicxml} lectura={lectura} alLeer={alLeer} {...voz} />
      {(semitonos !== 0 || ocultos.length > 0 || lista.some((p) => de(p.id).semitonos || de(p.id).oculta)) && (
        <button onClick={() => alLeer({ semitonos: 0, partes: {}, ocultos: [] })}>Volver todo al original</button>
      )}
      {eligiendo && <ElegirParte musicxml={musicxml} miParte={miParte} accion="Listo" alCerrar={(m) => { setEligiendo(false); if (m) alLeer({ miParte: m }) }} />}
    </section>
  )
}

function Mover({ nombre, valor, alCambiar }: { nombre: string; valor: number; alCambiar: (n: number) => void }) {
  const boton = (paso: number, texto: string, medida: string) => (
    <button
      aria-label={`${paso < 0 ? 'Bajar' : 'Subir'} ${medida}: ${nombre}`}
      disabled={Math.abs(valor + paso) > MAX_SEMITONOS}
      onClick={() => alCambiar(valor + paso)}
    >
      {texto}
    </button>
  )
  return (
    <div className="grupo">
      {boton(-12, '−8va', 'una octava')}
      {boton(-1, '−', 'un semitono')}
      <output>{nombrarSemitonos(valor)}</output>
      {boton(1, '+', 'un semitono')}
      {boton(12, '+8va', 'una octava')}
    </div>
  )
}
