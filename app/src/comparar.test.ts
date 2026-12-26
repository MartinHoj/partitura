import { expect, it } from 'vitest'
import { esperadasEn } from './analizarVoz'
import { Aguja, Oido, Sostenida, type Reconocida } from './afinacion'
import { comparar, describir, peores } from './comparar'
import type { Grabacion } from './datos'
import type { SonidoPropio } from './musica'
import { cantar } from './vozDePrueba'

const MUESTREO = 48_000
/** `alturas` es lo que se canta, y `escritas` lo que dice la partitura. Una nota por segundo, cuatro por compás. */
function probar(cantadas: (number | undefined)[], escritas: number[], { tarde = 0, vibrato = 0.4, dura = 1 } = {}) {
  const nota = Math.round(dura * MUESTREO)
  const sonido = new Float32Array(cantadas.length * nota + MUESTREO)
  cantadas.forEach((a, i) => a !== undefined && sonido.set(cantar(a, dura * 0.95, { vibrato }), i * nota + Math.round(tarde * MUESTREO)))
  const oidas: Reconocida[] = []
  const oido = new Oido(MUESTREO, (hora, altura) => altura !== undefined && oidas.push({ hora, altura }))
  oido.sumar(sonido, 0)
  const esperadas = escritas.map((altura, i): SonidoPropio => ({ parte: 'P1', pentagrama: 1, altura, nombre: `n${altura}`, inicio: i * dura, duracion: dura, notas: [`n${i}`], compas: `c${1 + Math.floor(i / 4)}` }))
  return comparar(esperadas, oidas, 1)
}
const ESCALA = [60, 62, 64, 65, 67, 69, 71, 72]

it('cantada bien, no marca nada', () => {
  expect(probar(ESCALA, ESCALA)).toMatchObject({ oidas: 8, esperadas: 8, bien: 8, compases: [] })
  // Con un poco de desvío, con vibrato y entrando tarde, tampoco.
  expect(probar(ESCALA.map((a, i) => a + (i % 2 ? 0.25 : -0.25)), ESCALA, { vibrato: 0.7, tarde: 0.1 })).toMatchObject({ bien: 8, compases: [] })
  expect(probar(ESCALA, ESCALA, { dura: 0.3, tarde: 0.03 })).toMatchObject({ oidas: 8, bien: 8 })
})

it('dice qué nota quedó alta, baja o fue otra, y en qué compás', () => {
  const s = probar([60, 61.5, 64, 65, 67, 69.55, 71, 70], ESCALA)
  expect(s).toMatchObject({ oidas: 8, bien: 5 })
  expect(s.compases.map((c) => [c.compas, describir(c.mal)])).toEqual([['c1', 'n62 bajo'], ['c2', 'n69 alto y Si♭ en lugar de n72']])
  expect(s.compases[1]!.mal.map((n) => n.notas[0])).toEqual(['n5', 'n7'])
})

it('una octava abajo no es desafinar, y lo que no se cantó no cuenta', () => {
  expect(probar(ESCALA.map((a) => a - 12), ESCALA)).toMatchObject({ bien: 8 })
  expect(probar([60, undefined, undefined, 65, 67, 69, 71, 72], ESCALA)).toMatchObject({ oidas: 6, esperadas: 8, bien: 6 })
  expect(probar(Array(8).fill(undefined), ESCALA)).toMatchObject({ oidas: 0, bien: 0, tendencia: 0, compases: [] })
})

it('dice si en general se va para abajo', () => {
  expect(probar(ESCALA.map((a) => a - 0.3), ESCALA).tendencia).toBeCloseTo(-0.3, 1)
})

it('muchas notas en un compás se resumen', () => {
  const mal = [60, 62, 64, 65].map((a) => ({ compas: 'c1', inicio: 0, nombre: `n${a}`, notas: [], desvio: 0.5, juicio: 'alta' as const }))
  expect(describir(mal)).toBe('n60 alto, n62 alto, n64 alto y más')
  expect(describir([mal[0]!, mal[0]!])).toBe('n60 alto')
})

function seguir<T>(sonido: Float32Array, quien: { mover: (hora: number, altura?: number) => T }) {
  const pasos: { hora: number; da: T }[] = []
  // La hora del aviso es cuando llegó el sonido, no la del medio del trozo.
  let llego = 0
  const oido = new Oido(MUESTREO, (hora, altura) => pasos.push({ hora: llego, da: quien.mover(hora, altura) }))
  for (let i = 0; i < sonido.length; i += 1024) {
    llego = (i + 1024) / MUESTREO
    oido.sumar(sonido.subarray(i, i + 1024), i / MUESTREO)
  }
  return pasos
}
const seguidas = (...partes: Float32Array[]) => Float32Array.from(partes.flatMap((p) => [...p]))

it('el afinador muestra la nota enseguida, sin temblar con el vibrato', () => {
  const pasos = seguir(seguidas(new Float32Array(MUESTREO / 2), cantar(57.2, 1.5, { vibrato: 0.5 }), new Float32Array(MUESTREO)), new Aguja())
  const primera = pasos.find((p) => p.da)!
  expect(primera.hora - 0.5).toBeLessThan(0.15)
  const firmes = pasos.filter((p) => p.hora > 0.8 && p.hora < 1.95).map((p) => p.da!)
  expect(firmes.every((m) => m.nota === 57 && Math.abs(m.desvio - 0.2) < 0.13)).toBe(true)
  expect(pasos.findLast((p) => p.da)!.hora).toBeLessThan(2.5)
})

it('cambia de nota rápido, y con otro La corre la referencia', () => {
  const pasos = seguir(seguidas(cantar(60, 1), cantar(64, 1)), new Aguja())
  expect(pasos.find((p) => p.da?.nota === 64)!.hora - 1).toBeLessThan(0.15)
  const aguja = new Aguja()
  aguja.la = 432
  expect(seguir(cantar(69, 0.8), aguja).at(-1)!.da!.desvio).toBeCloseTo(0.32, 1)
})

it('toma una nota solo si se sostiene', () => {
  const toma = (s: Float32Array) => seguir(s, new Sostenida()).find((p) => p.da !== undefined)
  expect(toma(cantar(43.2, 1.6, { vibrato: 0.5 }))).toMatchObject({ da: 43 })
  expect(toma(cantar(43, 0.7))).toBeUndefined()
  expect(toma(seguidas(...[60, 62, 64, 65, 67].map((a) => cantar(a, 0.4))))).toBeUndefined()
  expect(toma(new Float32Array(MUESTREO * 2))).toBeUndefined()
})

it('compara solo lo que sonó mientras se grababa', () => {
  const sonidos = ESCALA.map((altura, i) => ({ parte: 'P1', pentagrama: 1, altura, nombre: '', inicio: i, duracion: 1, notas: [`n${i}`] }))
  const musica = { sonidos, recorrido: [{ compas: 'c1', inicio: 0, pulsos: 4 }, { compas: 'c2', inicio: 4, pulsos: 4 }], duracion: 8, pulso: 60 }
  const con = (cambio: object, duracion: number) => esperadasEn({ duracion, antes: 1, atraso: 0.2, ajuste: 0, musica: { desde: 0, compas: 'c1', velocidad: 1, pulso: 60, ...cambio } } as Grabacion, musica as never, { id: 'P1' }).map((s) => s.notas[0])
  expect(con({}, 20)).toHaveLength(8)
  // Se cortó en la mitad de la cuarta nota.
  expect(con({}, 4.7)).toEqual(['n0', 'n1', 'n2'])
  // Repetía el primer compás, y siguió grabando un poco más.
  expect(con({ hasta: 4 }, 6.5)).toEqual(['n0', 'n1', 'n2', 'n3'])
  // Más lento, la misma grabación alcanza para menos notas.
  expect(con({ velocidad: 0.5 }, 5.2)).toEqual(['n0', 'n1'])
  expect(con({ desde: 4 }, 3.2)).toEqual(['n4', 'n5'])
})

it('si casi todo fue otra nota, lo dice y no marca una por una', () => {
  expect(probar(ESCALA.map((a) => a + 4), ESCALA)).toMatchObject({ noSeParece: true, compases: [], bien: 0 })
  expect(probar(ESCALA.map((a, i) => a + (i < 4 ? 3 : 0)), ESCALA)).toMatchObject({ noSeParece: false, bien: 4 })
})

it('para repasar elige los compases con más errores, en orden', () => {
  const compases = Array.from({ length: 20 }, (_, i) => ({ compas: `c${i + 1}`, inicio: i, mal: Array(i === 3 || i === 15 ? 3 : 1).fill(undefined) }))
  expect(peores(compases, 4).map((c) => c.compas)).toEqual(['c1', 'c2', 'c4', 'c16'])
  expect(peores(compases.slice(0, 2), 4)).toHaveLength(2)
})
