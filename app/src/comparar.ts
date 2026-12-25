import { mediana, POR_SEGUNDO, type Reconocida } from './afinacion'
import { NOTAS, type SonidoPropio } from './musica'

/** Cómo salió una nota. El margen es amplio: marcar cada temblor desanima y no ayuda. */
export type Juicio = 'bien' | 'alta' | 'baja' | 'otra'

export interface NotaOida {
  compas: string
  /** Como la partitura: en segundos a la velocidad escrita. */
  inicio: number
  nombre: string
  notas: string[]
  /** En semitonos. */
  desvio: number
  juicio: Juicio
  /** La que cantó, si fue otra. */
  cantada?: string
}

interface Compas { compas: string; inicio: number; mal: NotaOida[] }

export interface Resumen {
  /** Cuántas notas se pudieron comparar, de cuántas que tenía que cantar. */
  oidas: number
  esperadas: number
  bien: number
  /** Casi todo fue otra nota: se oyó la música, o cantó otra parte. Marcarle cada una no le sirve. */
  noSeParece: boolean
  /** Hacia dónde se va en general, en semitonos. */
  tendencia: number
  /** Los compases para repasar, en el orden en que se cantaron. */
  compases: Compas[]
}

/** Una nota más corta pasa antes de que la voz se asiente. */
const MIN_NOTA = 0.2
const CORTA = 0.4
/** Al empezar se llega a la nota desde otra, y al terminar se va. */
const LLEGA = 0.12
const SE_VA = 0.05
const MARGEN = 0.4
const MARGEN_CORTA = 0.55
const ES_OTRA = 0.75
/** Con menos que esto de la nota, no se sabe. */
const MIN_OIDO = 0.35

/** `oidas` va en orden, con la hora como lugar de la obra. `velocidad`: 1 es la escrita. */
export function comparar(esperadas: SonidoPropio[], oidas: Reconocida[], velocidad: number): Resumen {
  const notas: NotaOida[] = []
  const largas = esperadas.filter((e) => e.duracion / velocidad >= MIN_NOTA)
  let van = 0
  for (const e of largas) {
    const dura = e.duracion / velocidad
    const desde = e.inicio + Math.min(LLEGA, dura * 0.3) * velocidad
    const hasta = e.inicio + e.duracion - Math.min(SE_VA, dura * 0.15) * velocidad
    while (oidas[van] && oidas[van]!.hora < desde) van++
    const alturas: number[] = []
    for (let i = van; oidas[i] && oidas[i]!.hora < hasta; i++) alturas.push(oidas[i]!.altura)
    if (alturas.length < Math.max(3, ((hasta - desde) / velocidad) * POR_SEGUNDO * MIN_OIDO)) continue
    const directo = mediana(alturas) - e.altura
    // Cantarla una octava más arriba o más abajo no es desafinar.
    const desvio = directo - 12 * Math.round(directo / 12)
    const lejos = Math.abs(desvio)
    const juicio = lejos <= (dura < CORTA ? MARGEN_CORTA : MARGEN) ? 'bien' : lejos >= ES_OTRA ? 'otra' : desvio > 0 ? 'alta' : 'baja'
    notas.push({
      compas: e.compas, inicio: e.inicio, nombre: e.nombre, notas: e.notas, desvio, juicio,
      cantada: juicio === 'otra' ? NOTAS[(((e.altura + Math.round(desvio)) % 12) + 12) % 12] : undefined,
    })
  }
  const compases: Resumen['compases'] = []
  for (const n of notas) {
    if (n.juicio === 'bien') continue
    const ultimo = compases.at(-1)
    // Un compás que se repite se cuenta cada vez que se canta.
    if (ultimo?.compas === n.compas && n.inicio - ultimo.mal.at(-1)!.inicio < 20) ultimo.mal.push(n)
    else compases.push({ compas: n.compas, inicio: n.inicio, mal: [n] })
  }
  const otras = notas.filter((n) => n.juicio === 'otra').length
  const noSeParece = otras > notas.length / 2
  const deLaNota = notas.filter((n) => n.juicio !== 'otra').map((n) => n.desvio)
  return { oidas: notas.length, esperadas: largas.length, bien: notas.filter((n) => n.juicio === 'bien').length, noSeParece, tendencia: deLaNota.length ? mediana(deLaNota) : 0, compases: noSeParece ? [] : compases }
}

/** Los que más conviene repasar. Una lista larga desanima; el resto queda pintado en la partitura. */
export function peores(compases: Compas[], cuantos = 8): Compas[] {
  const elegidos = new Set(compases.toSorted((a, b) => b.mal.length - a.mal.length || a.inicio - b.inicio).slice(0, cuantos))
  return compases.filter((c) => elegidos.has(c))
}

const decir = ({ juicio, nombre, cantada }: NotaOida) => (juicio === 'otra' ? `${cantada} en lugar de ${nombre}` : `${nombre} ${juicio === 'alta' ? 'alto' : 'bajo'}`)

/** Las notas de un compás, por ejemplo «Sol bajo y Fa en lugar de Mi». */
export function describir(mal: NotaOida[]): string {
  const dichas = [...new Set(mal.map(decir))]
  const primeras = dichas.slice(0, 3)
  return dichas.length > 3 ? `${primeras.join(', ')} y más` : new Intl.ListFormat('es').format(primeras)
}
