import { expect, it } from 'vitest'
import type { Musica, Sonido } from './musica'
import { notasAfuera, notasDe, sugerir, type NotaCantada } from './registro'

const TENOR = { grave: 48, aguda: 69 }
const iguales = () => 0
const nota = (altura: number, duracion = 1, compas = 'c1'): NotaCantada => ({ altura, duracion, compas, nombre: '', notas: [`${compas}-${altura}`] })
const notas = (...alturas: number[]) => alturas.map((a) => nota(a))

it('si entra en el registro, no sugiere nada', () => {
  expect(sugerir(notas(48, 55, 60, 69), TENOR, 0, iguales)).toMatchObject({ mover: 0, porAbajo: 0, porEncima: 0, quedan: 0, grave: { altura: 48 }, aguda: { altura: 69 } })
})

it('propone el tono más cercano en el que entra entera', () => {
  expect(sugerir(notas(57, 60, 65, 72, 71), TENOR, 0, iguales)).toMatchObject({ mover: -3, porEncima: 2, quedan: 0 })
  expect(sugerir(notas(45, 50, 55, 60), TENOR, 0, iguales)).toMatchObject({ mover: 3, porAbajo: 1, quedan: 0 })
})

it('cuenta desde el tono en el que está ahora, pero se queda cerca del escrito', () => {
  // Escrita entra sin moverla. Ahora está 8 semitonos más arriba.
  expect(sugerir(notas(58, 68, 77), TENOR, 8, iguales)).toMatchObject({ mover: -8, porEncima: 1 })
})

it('si no entra en ningún tono, elige donde queda menos tiempo afuera, sin irse lejos por casi nada', () => {
  const ancha = [nota(43, 1), nota(52, 10), nota(60, 10), nota(72, 6), nota(65, 1)]
  // Tres más abajo salva la aguda, que dura más. La grave queda afuera igual.
  expect(sugerir(ancha, TENOR, 0, iguales)).toMatchObject({ mover: -3, porAbajo: 1, porEncima: 1, quedan: 1 })
  // Subirla nueve ganaría una décima de segundo en cien: no vale la pena.
  const parejas = [nota(39, 5.1), nota(48, 45), nota(57, 45), nota(60, 1), nota(69, 5)]
  expect(sugerir(parejas, TENOR, 0, iguales)!.mover).toBe(0)
})

it('pesa el tiempo y no la cantidad', () => {
  const larga = [nota(72, 8), nota(65), nota(60), nota(55), ...Array.from({ length: 4 }, () => nota(47, 0.25)), nota(50)]
  const s = sugerir(larga, TENOR, 0, iguales)!
  expect(s).toMatchObject({ mover: -3, porEncima: 1, porAbajo: 4, quedan: 5 })
})

it('si dos tonos empatan, prefiere el de menos alteraciones', () => {
  const registro = { grave: 50, aguda: 60 }
  // Con una sola nota rara vez pasa; con notas que entran justo a los dos lados, sí.
  const s = sugerir([nota(49, 1), nota(61, 1), nota(55, 30), nota(54, 30)], registro, 0, (m) => (m > 0 ? 1 : 5))!
  expect(s.mover).toBe(0) // Moverla no la mejora: una de las dos queda siempre afuera.
  expect(sugerir([nota(61, 1), nota(55), nota(57), nota(58)], { grave: 50, aguda: 57 }, 0, (m) => Math.abs(m))!.mover).toBe(-4)
})

it('una nota sola muy lejos no se cuenta, y se avisa', () => {
  expect(sugerir(notas(55, 57, 60, 62, 86), TENOR, 0, iguales)).toMatchObject({ mover: 0, porEncima: 0, rara: { altura: 86 }, aguda: { altura: 62 } })
  // Dos veces ya no parece un error.
  expect(sugerir(notas(55, 57, 60, 86, 86), TENOR, 0, iguales)!.rara).toBeUndefined()
})

it('sin notas no hay qué decir', () => {
  expect(sugerir([], TENOR, 0, iguales)).toBeUndefined()
})

const sonido = (altura: number, inicio: number, parte = 'P1', duracion = 1, escrita = `${altura}-${inicio}`): Sonido => ({ parte, pentagrama: 1, altura, nombre: '', inicio, duracion, notas: [escrita] })
const musica = (sonidos: Sonido[], compases: string[]): Musica => ({
  sonidos, pulsos: [], pulso: 60, duracion: compases.length * 4,
  recorrido: compases.map((compas, i) => ({ compas, inicio: i * 4, duracion: 4, golpe: 1, golpes: 4, faltan: 0 })),
})

it('toma solo su voz, y una nota repetida se cuenta una vez pero suma su tiempo', () => {
  const vuelta = (desde: number) => [sonido(60, desde, 'P1', 1, 'a'), sonido(64, desde, 'P1', 1, 'b'), sonido(65, desde + 1, 'P1', 1, 'c')]
  const m = musica([...vuelta(0), sonido(40, 0, 'P2'), ...vuelta(4), sonido(67, 8, 'P1', 1, 'd')].sort((x, y) => x.inicio - y.inicio), ['c1', 'c1', 'c2'])
  expect(notasDe(m, { id: 'P1' })).toMatchObject([{ altura: 64, compas: 'c1', duracion: 2 }, { altura: 65, duracion: 2 }, { altura: 67, compas: 'c2', duracion: 1 }])
  expect(notasDe(m, { id: 'P1', abajo: true, octavaAbajo: true }).map((n) => n.altura)).toEqual([48, 53, 55])
  expect(notasDe(m, { id: 'P9' })).toEqual([])
})

it('con dos voces de distinto ritmo, no toma las notas que canta la otra', () => {
  // La de arriba sostiene cuatro tiempos mientras la de abajo se mueve, y terminan en unísono.
  const m = musica([sonido(72, 0, 'P1', 4), sonido(60, 0, 'P1', 2), sonido(62, 2, 'P1', 2), sonido(65, 4, 'P1', 1, 'x'), sonido(65, 4, 'P1', 1, 'y')], ['c1', 'c2'])
  expect(notasDe(m, { id: 'P1' }).map((n) => [n.altura, n.duracion])).toEqual([[72, 4], [65, 1]])
  expect(notasDe(m, { id: 'P1', abajo: true }).map((n) => n.altura)).toEqual([60, 62, 65])
})

it('dice qué notas quedan afuera, con las que tienen ligadas', () => {
  const ligada = { ...nota(70, 4, 'c3'), notas: ['n8', 'n9'] }
  expect([...notasAfuera([nota(47, 1, 'c1'), nota(60, 1, 'c2'), ligada], TENOR)]).toEqual(['c1-47', 'n8', 'n9'])
})
