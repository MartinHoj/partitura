import { describe, expect, it } from 'vitest'
import { frecuenciaDe, Oido } from './afinacion'
import { cantar } from './vozDePrueba'

const MUESTREO = 48_000
function oir(sonido: Float32Array, muestreo = MUESTREO) {
  const oidas: { hora: number; altura?: number }[] = []
  const oido = new Oido(muestreo, (hora, altura) => oidas.push({ hora, altura }))
  for (let i = 0; i < sonido.length; i += 1024) oido.sumar(sonido.subarray(i, i + 1024), i / muestreo)
  return oidas
}
const MI_GRAVE = 40
const DO_AGUDO = 84

describe('reconoce la altura', () => {
  const VOCALES = { a: [700, 1200, 2600], i: [300, 2300, 3000], u: [320, 800, 2300] }
  for (const [nombre, vocal] of Object.entries(VOCALES)) {
    it(`de Mi grave a Do agudo, en una «${nombre}»`, () => {
      for (let altura = MI_GRAVE; altura <= DO_AGUDO; altura++) {
        const oidas = oir(cantar(altura + 0.23, 0.4, { vocal }))
        const bien = oidas.filter((o) => o.altura !== undefined && Math.abs(o.altura - altura - 0.23) < 0.08)
        expect(bien.length / oidas.length, `altura ${altura}: ${oidas.slice(0, 4).map((o) => o.altura?.toFixed(2))}`).toBeGreaterThanOrEqual(0.95)
      }
    })
  }

  it('con vibrato, el promedio da la nota', () => {
    for (const altura of [43, 52, 60, 67, 76, 83]) {
      const oidas = oir(cantar(altura, 1.4, { vibrato: 0.7 })).map((o) => o.altura)
      const oidos = oidas.filter((a) => a !== undefined)
      expect(oidos.length / oidas.length).toBeGreaterThan(0.95)
      expect(oidos.reduce((a, b) => a + b) / oidos.length).toBeCloseTo(altura, 0.9)
      expect(Math.max(...oidos.map((a) => Math.abs(a - altura)))).toBeLessThan(0.9)
    }
  })

  it('también a otra velocidad de muestreo, y con la voz muy baja', () => {
    for (const muestreo of [44_100, 16_000]) expect(oir(cantar(62, 0.4, { muestreo }), muestreo).every((o) => Math.abs(o.altura! - 62) < 0.08)).toBe(true)
    expect(oir(cantar(55, 0.4, { volumen: 0.01, ruido: 0.0005 })).filter((o) => Math.abs((o.altura ?? 0) - 55) < 0.1).length).toBeGreaterThan(15)
  })

  it('dice a qué hora fue', () => {
    const silencio = new Float32Array(MUESTREO)
    const sonido = new Float32Array(MUESTREO * 2)
    sonido.set(silencio)
    sonido.set(cantar(60, 1), MUESTREO)
    const primera = oir(sonido).find((o) => o.altura !== undefined)!
    expect(primera.hora).toBeGreaterThan(0.96)
    expect(primera.hora).toBeLessThan(1.04)
  })
})

describe('no marca nada', () => {
  const nada = (x: Float32Array) => oir(x).filter((o) => o.altura !== undefined).length / oir(x).length
  const largo = MUESTREO * 3
  it('en silencio', () => expect(nada(new Float32Array(largo))).toBe(0))
  it('con ruido de sala, suave o fuerte', () => {
    for (const fuerza of [0.002, 0.05, 0.4]) expect(nada(Float32Array.from({ length: largo }, () => (Math.random() * 2 - 1) * fuerza))).toBe(0)
  })
  it('con un ruido grave, como el del viento o la calle', () => {
    let x = 0
    expect(nada(Float32Array.from({ length: largo }, () => (x = 0.995 * x + (Math.random() - 0.5) * 0.05)))).toBeLessThan(0.02)
  })
  it('con el zumbido de un enchufe', () => {
    expect(nada(Float32Array.from({ length: largo }, (_, i) => 0.003 * Math.sin((2 * Math.PI * 50 * i) / MUESTREO) + 0.001 * Math.sin((2 * Math.PI * 100 * i) / MUESTREO)))).toBe(0)
  })
})

it('las alturas y las frecuencias van y vuelven', () => {
  expect(frecuenciaDe(69)).toBe(440)
  expect(frecuenciaDe(60)).toBeCloseTo(261.63, 1)
})
