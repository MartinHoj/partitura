import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import corazon from './corazon.svg?raw'

let desde = 0
let hasta = -Infinity
let alaVista = 0
/** Abrir una obra pasa por varias pantallas seguidas: cada una sigue el dibujo donde lo dejó la anterior. Dice cuánto hace que empezó. */
export function seguirDibujo(ahora: number): number {
  if (!alaVista && ahora - hasta > 300) desde = ahora
  return ahora - desde
}
export function mostrarDibujo(reloj = () => performance.now()): () => void {
  alaVista++
  return () => { alaVista--; hasta = reloj() }
}

/** Sin los tramos con que se dibuja: solo late. */
const quieto = corazon.replace(/<mask.*<\/mask>\n/g, '')

const Corazon = ({ clase, dibujo }: { clase: string; dibujo: string }) => <span className={`corazon ${clase}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: dibujo }} />

/** Mientras algo se abre: el corazón de claves se dibuja y después late. */
export function Cargando({ texto }: { texto: string }) {
  const [t] = useState(() => seguirDibujo(performance.now()))
  useEffect(() => mostrarDibujo(), [])
  return (
    <div className="cargando" role="status" style={{ '--t': `${-Math.round(t)}ms` } as CSSProperties}>
      <Corazon clase="dibuja" dibujo={corazon} />
      <p>{texto}</p>
    </div>
  )
}

/** El mismo corazón, chico, al lado de un texto que cuenta cómo va algo largo. */
export const Latido = () => <Corazon clase="chico" dibujo={quieto} />
export const Trabajando = ({ children }: { children: ReactNode }) => <p role="status" className="trabajando"><Latido /><span>{children}</span></p>
