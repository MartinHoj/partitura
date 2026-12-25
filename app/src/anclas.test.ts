import { describe, expect, it } from 'vitest'
import { anclar, distanciaATrazo, ubicar, type Caja } from './anclas'

const caja = (compas: string, x: number, y = 100, pentagrama = 0): Caja => ({ compas, pentagrama, x, y, ancho: 100, alto: 40 })

describe('anclas', () => {
  it('vuelve al mismo lugar si la hoja no cambia', () => {
    const cajas = [caja('a', 0)]
    const trazo = [{ x: 10, y: 110 }, { x: 60, y: 120 }]
    const vuelto = ubicar(anclar(trazo, cajas)[0]!, cajas)!.puntos
    for (const [i, extremo] of [[0, trazo[0]!], [-1, trazo[1]!]] as const) {
      expect(vuelto.at(i)!.x).toBeCloseTo(extremo.x)
      expect(vuelto.at(i)!.y).toBeCloseTo(extremo.y)
    }
  })

  it('sigue al compás cuando se mueve y cambia de ancho', () => {
    const tramo = anclar([{ x: 50, y: 120 }], [caja('a', 0)])[0]!
    expect(ubicar(tramo, [{ ...caja('a', 300, 500), ancho: 200 }])?.puntos).toEqual([{ x: 400, y: 520 }])
  })

  it('separa el trazo si los compases quedan en renglones distintos', () => {
    const tramos = anclar([{ x: 80, y: 120 }, { x: 120, y: 120 }], [caja('a', 0), caja('b', 100)])
    expect(tramos.map((t) => t.compas)).toEqual(['a', 'b'])
    const enOtroRenglon = ubicar(tramos[1]!, [caja('a', 0), caja('b', 0, 400)])!.puntos
    expect(enOtroRenglon.every((p) => p.y === 420)).toBe(true)
  })

  it('no desborda el compás al cambiar de renglón, aunque el dedo vaya rápido', () => {
    const tramos = anclar([{ x: 50, y: 120 }, { x: 250, y: 120 }], [caja('a', 0), caja('b', 100), caja('c', 200)])
    expect(tramos.map((t) => t.compas)).toEqual(['a', 'b', 'c'])
    expect(tramos.flatMap((t) => t.puntos).every((p) => p.x >= 0 && p.x <= 1)).toBe(true)
  })

  it('no salta de la voz al piano a mitad de trazo', () => {
    const cajas = [caja('a', 0, 100, 0), caja('a', 0, 200, 1)]
    const tramos = anclar([{ x: 10, y: 130 }, { x: 50, y: 190 }], cajas)
    expect(tramos).toHaveLength(1)
    expect(tramos[0]!.pentagrama).toBe(0)
  })

  it('no dibuja nada si el compás está en otra hoja', () => {
    expect(ubicar(anclar([{ x: 5, y: 110 }], [caja('a', 0)])[0]!, [caja('z', 0)])).toBeUndefined()
  })
})

describe('distanciaATrazo', () => {
  const trazo = [{ x: 0, y: 0 }, { x: 100, y: 0 }]
  it('mide hasta el segmento, no solo hasta sus puntos', () => {
    expect(distanciaATrazo({ x: 50, y: 7 }, trazo)).toBe(7)
    expect(distanciaATrazo({ x: 103, y: 4 }, trazo)).toBe(5)
  })
  it('acepta un trazo de un solo punto', () => {
    expect(distanciaATrazo({ x: 3, y: 4 }, [{ x: 0, y: 0 }])).toBe(5)
  })
})
