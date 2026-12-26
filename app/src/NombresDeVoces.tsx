import { useState } from 'react'
import { decirVoz, leerPartes, llamarParte, vocesDe } from './partes'
import { useDialogo } from './useDialogo'
import { CUERDAS, type Cuerda, type Voz } from './voces'

const NUMEROS = [1, 2, 3, 4]
/** Un nombre que la app entiende como voces del coro, y uno que nunca. */
const SON_VOCES = 'Coro'
const TECLADO = 'Acompañamiento'

/** Qué voz es cada línea. La app lo deduce, pero puede equivocarse: acá se corrige. Sin resultado: se canceló. */
export function NombresDeVoces({ musicxml, alCerrar }: { musicxml: string; alCerrar: (musicxml?: string) => void }) {
  const dialogo = useDialogo()
  const [xml, setXml] = useState(musicxml)
  /** La parte a la que se le está escribiendo otro nombre. */
  const [escribiendo, setEscribiendo] = useState<string>()
  const partes = leerPartes(xml)
  const voces = vocesDe(partes)
  const parteDe = (v: Voz) => partes.find((p) => p.id === v.parte)!

  /** “Pentagrama 1, arriba”. */
  function ubicar(v: Voz): string {
    const antes = partes.slice(0, partes.indexOf(parteDe(v))).reduce((n, p) => n + p.pentagramas, 0)
    const { pentagramas } = parteDe(v)
    if (pentagramas > 1 && !v.pentagrama) return `Pentagramas ${antes + 1} y ${antes + pentagramas}`
    return `Pentagrama ${antes + (v.pentagrama ?? 1)}${v.lugar ? `, ${v.lugar}` : ''}`
  }

  function elegir(i: number, que: string) {
    const v = voces[i]!
    setEscribiendo(que === 'otro' ? v.parte : undefined)
    if (que === 'coro') setXml(llamarParte(xml, v.parte, SON_VOCES))
    else if (que === 'teclado') setXml(llamarParte(xml, v.parte, TECLADO))
    else if (que && que !== 'otro') setXml(decirVoz(xml, i, que as Cuerda))
  }

  return (
    <dialog ref={dialogo} tabIndex={-1} aria-label="Nombres de las voces" className="nombres" onClose={() => alCerrar(dialogo.current!.returnValue === 'listo' && xml !== musicxml ? xml : undefined)}>
      <div className="confirmar">
        <h2>Nombres de las voces</h2>
        {voces.some((v) => v.deducida) && <p>La partitura no los dice: la app los dedujo por la clave y la altura de cada línea. Si alguno está mal, cambialo.</p>}
        <div className="filas">
          {voces.map((v, i) => {
            const { voces: suyas, pentagramas } = parteDe(v)
            const otro = escribiendo === v.parte || (!v.cuerda && !suyas.length)
            const compartida = suyas.length > 1
            return (
              <div className="fila" key={i}>
                <span>{ubicar(v)}</span>
                <select aria-label={`Qué es: ${ubicar(v)}`} value={otro ? 'otro' : v.cuerda ?? ''} onChange={(e) => elegir(i, e.target.value)}>
                  {!otro && !v.cuerda && <option value="">Voz</option>}
                  {(pentagramas === 1 || suyas.length > 0) && CUERDAS.map((c) => <option key={c}>{c}</option>)}
                  {pentagramas > 1 && !suyas.length && <option value="coro">Voces del coro</option>}
                  {pentagramas > 1 && suyas.length > 0 && <option value="teclado">No son voces</option>}
                  {!compartida && <option value="otro">Otro</option>}
                </select>
                {v.cuerda && !otro && (
                  <select aria-label={`Número: ${ubicar(v)}`} value={v.nombre.split(' ')[1] ?? ''} onChange={(e) => setXml(decirVoz(xml, i, v.cuerda!, Number(e.target.value) || undefined))}>
                    {voces.filter((o) => o.cuerda === v.cuerda).length === 1 && <option value="">—</option>}
                    {NUMEROS.map((n) => <option key={n}>{n}</option>)}
                  </select>
                )}
                {otro && (
                  <input
                    key={v.nombre}
                    aria-label={`Nombre: ${ubicar(v)}`}
                    defaultValue={v.nombre}
                    maxLength={40}
                    autoComplete="off"
                    enterKeyHint="done"
                    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                    onBlur={(e) => {
                      const nombre = e.target.value.replace(/\s+/g, ' ').trim()
                      if (!nombre || nombre === v.nombre) return
                      setEscribiendo(undefined)
                      setXml(llamarParte(xml, v.parte, nombre))
                    }}
                  />
                )}
              </div>
            )
          })}
        </div>
        <div className="fila">
          <span className="espacio" />
          <button onClick={() => dialogo.current!.close()}>Cancelar</button>
          <button className="principal" onClick={() => dialogo.current!.close('listo')}>Listo</button>
        </div>
      </div>
    </dialog>
  )
}
