import type { Lectura, MiParte } from './datos'

/** Lo último que eligió en este dispositivo, para proponerlo en otras obras: quien es tenor, suele ser tenor. */
const GUARDADA = 'miParte'
interface Costumbre { nombre?: string; octavaAbajo?: boolean }

export const leerCostumbre = () => JSON.parse(localStorage.getItem(GUARDADA) ?? '{}') as Costumbre
export const guardarCostumbre = (cambio: Costumbre) => localStorage.setItem(GUARDADA, JSON.stringify({ ...leerCostumbre(), ...cambio }))

/** Qué canta en esta obra. Si todavía no lo dijo, en qué octava suele cantar. */
export const miParteDe = ({ miParte }: Lectura): MiParte => miParte ?? { octavaAbajo: leerCostumbre().octavaAbajo }
