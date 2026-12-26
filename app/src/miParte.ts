import type { Lectura, MiParte } from './datos'
import { vocesDe, type Parte } from './partes'
import type { Voz } from './voces'

/** Lo último que eligió en este dispositivo, para proponerlo en otras obras: quien es tenor, suele ser tenor. */
const GUARDADA = 'miParte'
interface Costumbre { nombre?: string; octavaAbajo?: boolean }

export const leerCostumbre = () => JSON.parse(localStorage.getItem(GUARDADA) ?? '{}') as Costumbre
export const guardarCostumbre = (cambio: Costumbre) => localStorage.setItem(GUARDADA, JSON.stringify({ ...leerCostumbre(), ...cambio }))

/** Qué canta en esta obra. Si todavía no lo dijo, en qué octava suele cantar. */
export const miParteDe = ({ miParte }: Lectura): MiParte => miParte ?? { octavaAbajo: leerCostumbre().octavaAbajo }

/** Cuál de las voces de la obra es la suya. Si hay una sola, es esa. */
export function miVozEn(partes: Parte[], { id, pentagrama, abajo }: MiParte): Voz | undefined {
  const voces = vocesDe(partes)
  const suyas = voces.filter((v) => v.parte === id && (!pentagrama || !v.pentagrama || v.pentagrama === pentagrama))
  return voces.length === 1 ? voces[0] : suyas.find((v) => (v.lugar === 'abajo') === !!abajo) ?? suyas[0]
}

/** Deja una voz como su parte. Si no comparte el pentagrama, puede seguir eligiendo entre dos notas juntas. */
export const conVoz = (mia: MiParte, voz: Voz | undefined): MiParte => ({
  ...mia, id: voz?.parte, pentagrama: voz?.pentagrama, abajo: voz?.lugar ? voz.lugar === 'abajo' || undefined : mia.abajo,
})
