import { expect, it } from 'vitest'
import { elegirCorte, separarRenglones, type Renglon } from './mitades'

const renglones = (...ys: [number, number][]): Renglon[] => ys.map(([arriba, abajo]) => ({ arriba, abajo }))
const cuatro = renglones([20, 180], [220, 380], [420, 580], [620, 780])

it('corta entre los dos renglones más cercanos al medio', () => {
  expect(elegirCorte(cuatro, cuatro, 800)).toEqual({ corte: 414, hasta: 400 })
})

it('la que sigue se muestra hasta su último renglón entero', () => {
  const c = elegirCorte(cuatro, renglones([20, 300], [340, 620], [660, 790]), 800)!
  expect(c).toEqual({ corte: 414, hasta: 320 })
})

it('sin un blanco entre renglones, o con un solo renglón, la página se pasa entera', () => {
  expect(elegirCorte(renglones([20, 780]), cuatro, 800)).toBeUndefined()
  expect(elegirCorte([], cuatro, 800)).toBeUndefined()
  expect(elegirCorte(renglones([20, 60], [90, 780]), cuatro, 800)).toBeUndefined()
})

it('si de la que sigue no entra ningún renglón, también', () => {
  expect(elegirCorte(cuatro, renglones([20, 600]), 800)).toBeUndefined()
  expect(elegirCorte(cuatro, [], 800)).toBeUndefined()
})

it('ningún renglón de la actual queda tapado ni cortado abajo, aunque se toquen', () => {
  const { corte } = elegirCorte(renglones([0, 402], [398, 800]), renglones([0, 390], [400, 800]), 800)!
  expect(corte).toBe(398)
})

it('separa los renglones por el blanco, sin despegar la letra de su pentagrama', () => {
  const filas = new Float32Array(100)
  // Dos renglones: pentagrama, letra a 2 filas, y 12 filas hasta el que sigue.
  for (const [a, b] of [[10, 20], [22, 25], [37, 47], [49, 52], [64, 74], [76, 79]] as const) filas.fill(0.5, a, b)
  expect(separarRenglones(filas)).toEqual(renglones([10, 25], [37, 52], [64, 79]).map((r) => ({ arriba: r.arriba / 100, abajo: r.abajo / 100 })))
  expect(separarRenglones(new Float32Array(100))).toEqual([])
})

it('un título muy separado no hace que se junten los demás', () => {
  const filas = new Float32Array(100)
  for (const [a, b] of [[0, 3], [30, 45], [52, 67], [74, 89]] as const) filas.fill(0.5, a, b)
  expect(separarRenglones(filas).length).toBe(4)
})
