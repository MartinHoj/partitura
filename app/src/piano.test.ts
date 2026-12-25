import { expect, it } from 'vitest'
import { arranque, cercana } from './piano'

const archivos = Object.keys(import.meta.glob('../public/piano/*.m4a')).map((a) => Number(/(\d+)\.m4a$/.exec(a)![1]))

it('cada nota tiene una grabación a un semitono o menos', () => {
  for (let altura = 21; altura <= 108; altura++) {
    expect(archivos).toContain(cercana(altura))
    expect(Math.abs(cercana(altura) - altura)).toBeLessThanOrEqual(1)
  }
  expect(archivos).toHaveLength(30)
})

it('fuera del teclado usa la última', () => expect([cercana(10), cercana(120)]).toEqual([21, 108]))

it('encuentra dónde empieza a sonar, sin contar el ruido del formato', () => {
  const x = new Float32Array(1000)
  x[100] = 0.0005
  x[400] = 0.02
  x[500] = -0.8
  expect(arranque(x)).toBe(400)
  expect(arranque(new Float32Array(10))).toBe(0)
})
