import type { MiParte } from './datos'
import { seguirVoz, type Musica } from './musica'

/** De la nota más grave a la más aguda que canta cómodo, como suenan: 60 es el Do central. */
export interface Registro { grave: number; aguda: number }

/** De dónde partir. Son los registros habituales en un coro. */
export const VOCES: { nombre: string; registro: Registro }[] = [
  { nombre: 'Soprano', registro: { grave: 60, aguda: 81 } },
  { nombre: 'Contralto', registro: { grave: 53, aguda: 74 } },
  { nombre: 'Tenor', registro: { grave: 48, aguda: 69 } },
  { nombre: 'Bajo', registro: { grave: 41, aguda: 62 } },
]
export const MAS_GRAVE = 33
export const MAS_AGUDA = 93
/** Menos que esto no es un registro para cantar. */
const MIN_ANCHO = 5

const GUARDADO = 'registro'

export function esRegistro(r: unknown): r is Registro {
  const { grave, aguda } = (r ?? {}) as Partial<Registro>
  return Number.isInteger(grave) && Number.isInteger(aguda) && grave! >= MAS_GRAVE && aguda! <= MAS_AGUDA && aguda! - grave! >= MIN_ANCHO
}

/** Es de la persona, no de la obra: vale para todas. */
export function leerRegistro(): Registro | undefined {
  try {
    const r: unknown = JSON.parse(localStorage.getItem(GUARDADO) ?? 'null')
    return esRegistro(r) ? { grave: r.grave, aguda: r.aguda } : undefined
  } catch {
    return undefined
  }
}

export const guardarRegistro = (r: Registro) => localStorage.setItem(GUARDADO, JSON.stringify(r))

const CASI = 0.01
const MAX_CAMBIO = 12
/** Una nota sola, a más de una sexta de todas las demás, seguramente es un error de la conversión. */
const MUY_LEJOS = 10
/** Si no entra en ningún tono, no vale la pena irse lejos por ganar menos que esto. */
const CASI_IGUAL = 0.02

/** Una nota escrita. Si se repite, suma todas las veces que se canta. */
export interface NotaCantada {
  altura: number
  nombre: string
  compas: string
  duracion: number
  /** Su identificador en la partitura, y los de las que tiene ligadas. */
  notas: string[]
}

/** Las notas que canta, como suenan. */
export function notasDe(musica: Musica, miParte: MiParte): NotaCantada[] {
  const escritas = new Map<string, NotaCantada>()
  for (const { compas, altura, nombre, duracion, notas } of seguirVoz(musica, miParte)) {
    const ya = escritas.get(notas[0]!)
    if (ya) ya.duracion += duracion
    else escritas.set(notas[0]!, { altura, nombre, compas, duracion, notas })
  }
  return [...escritas.values()]
}

export interface Sugerencia {
  grave: NotaCantada
  aguda: NotaCantada
  /** Cuántas notas quedan afuera, en el tono de ahora. */
  porAbajo: number
  porEncima: number
  /** Cuántos semitonos conviene mover, desde el tono de ahora. 0 si ya es el mejor. */
  mover: number
  /** Cuántas quedarían afuera después de moverla. */
  quedan: number
  /** Una nota tan lejos de las demás que no se cuenta. */
  rara?: NotaCantada
}

/** `alteraciones` dice cuántos sostenidos o bemoles tendría la obra al moverla: decide si dos tonos empatan. */
export function sugerir(notas: NotaCantada[], { grave, aguda }: Registro, semitonos: number, alteraciones: (mover: number) => number): Sugerencia | undefined {
  const { quedan: cantadas, rara } = apartarRara(notas)
  if (!cantadas.length) return undefined
  const total = cantadas.reduce((t, n) => t + n.duracion, 0)
  const afuera = (mover: number) => cantadas.filter((n) => n.altura + mover < grave || n.altura + mover > aguda)
  const tonos = Array.from({ length: 2 * MAX_CAMBIO + 1 }, (_, i) => i - MAX_CAMBIO - semitonos)
    .map((mover) => ({ mover, tiempo: afuera(mover).reduce((t, n) => t + n.duracion, 0) }))
  const menor = Math.min(...tonos.map((t) => t.tiempo))
  const limite = menor < CASI ? CASI : menor + total * CASI_IGUAL
  // Lo que importa es alejarse poco de como está escrita, no de como está ahora.
  const lejos = ({ mover }: { mover: number }) => Math.abs(mover + semitonos)
  const buenos = tonos.filter((t) => t.tiempo < limite || t.tiempo === menor).sort((a, b) => lejos(a) - lejos(b) || alteraciones(a.mover) - alteraciones(b.mover) || a.mover - b.mover)
  // Si en el tono de ahora ya entra igual de bien, no hay nada para sugerir.
  const mover = buenos.some((t) => t.mover === 0) ? 0 : buenos[0]!.mover
  const porAltura = cantadas.toSorted((a, b) => a.altura - b.altura)
  return {
    grave: porAltura[0]!,
    aguda: porAltura.at(-1)!,
    porAbajo: cantadas.filter((n) => n.altura < grave).length,
    porEncima: cantadas.filter((n) => n.altura > aguda).length,
    mover,
    quedan: afuera(mover).length,
    rara,
  }
}

function apartarRara(notas: NotaCantada[]): { quedan: NotaCantada[]; rara?: NotaCantada } {
  const orden = notas.toSorted((a, b) => a.altura - b.altura)
  if (orden.length < 4) return { quedan: notas }
  const [primera, segunda, penultima, ultima] = [orden[0]!, orden[1]!, orden.at(-2)!, orden.at(-1)!]
  const rara = ultima.altura - penultima.altura >= MUY_LEJOS ? ultima : segunda.altura - primera.altura >= MUY_LEJOS ? primera : undefined
  return { quedan: notas.filter((n) => n !== rara), rara }
}

/** Las notas escritas que quedan fuera del registro, por su identificador. */
export const notasAfuera = (notas: NotaCantada[], { grave, aguda }: Registro) => new Set(notas.filter((n) => n.altura < grave || n.altura > aguda).flatMap((n) => n.notas))
