import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Musica } from './musica'
import * as piano from './piano'
import { Reproductor, ubicarTramo, type Tramo } from './reproductor'
import { Diapason, Sonidos } from './sonidos'

vi.mock('./piano', async (real) => {
  const { cercana } = await real<typeof import('./piano')>()
  const grabada = (altura: number) => ({ sonido: { nota: cercana(altura) } as unknown as AudioBuffer, desde: 0.01, altura: cercana(altura) })
  return { cercana, grabadaPara: vi.fn(grabada), pedirGrabada: vi.fn(async (altura: number) => grabada(altura)) }
})

/** Un audio de mentira: anota qué se programó y a qué hora. */
let hora = 0
let sonado: { cuando: number; hasta: number; golpe: boolean; altura: number; salto?: number }[] = []

beforeEach(() => {
  vi.useFakeTimers()
  hora = 0
  sonado = []
  const parametro = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} })
  const nodo = () => ({ connect: (otro: unknown) => otro, disconnect() {}, gain: parametro() })
  vi.stubGlobal('AudioContext', class {
    destination = nodo()
    get currentTime() { return hora }
    createGain = nodo
    createDynamicsCompressor = nodo
    createPeriodicWave = () => ({})
    resume = async () => undefined
    suspend = async () => undefined
    createBufferSource() {
      const este = { cuando: 0, hasta: 0, golpe: false, altura: 0, salto: 0 }
      const playbackRate = parametro()
      return {
        ...nodo(), playbackRate, buffer: { nota: 0 },
        start(cuando: number, salto: number) { sonado.push(Object.assign(este, { cuando, salto, altura: Math.round(this.buffer.nota + 12 * Math.log2(playbackRate.value)) })) },
        stop(hasta: number) { este.hasta = hasta },
      }
    }
    close = async () => undefined
    createOscillator() {
      const este = { cuando: 0, hasta: 0, golpe: true, altura: 0 }
      const frequency = parametro()
      return {
        ...nodo(), frequency, type: '',
        setPeriodicWave() { este.golpe = false },
        start(cuando: number) { sonado.push(Object.assign(este, { cuando, altura: Math.round(69 + 12 * Math.log2(frequency.value / 440)) })) },
        // Callar antes de tiempo adelanta el final.
        stop(hasta: number) { este.hasta = hasta },
      }
    }
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function pasar(segundos: number) {
  for (let i = 0; i < Math.round(segundos * 20); i++) {
    hora += 0.05
    vi.advanceTimersByTime(50)
  }
}

/** Compases de 4 negras en negra = 60, con una nota por compás: 60 en el primero, 61 en el segundo… */
const obra = (compases: number[], negra = 1): Musica => ({
  sonidos: compases.map((n, i) => ({ parte: 'P1', pentagrama: 1, altura: 59 + n, nombre: '', inicio: i * 4 * negra, duracion: 4 * negra, notas: [] })),
  recorrido: compases.map((n, i) => ({ compas: `c${n}`, inicio: i * 4 * negra, duracion: 4 * negra, golpe: negra, golpes: 4, faltan: 0 })),
  pulsos: compases.flatMap((_, i) => [0, 1, 2, 3].map((k) => ({ inicio: (i * 4 + k) * negra, fuerte: k === 0 }))),
  pulso: 60 / negra,
  duracion: compases.length * 4 * negra,
})

function crear(musica: Musica) {
  const compases: (string | undefined)[] = []
  const r = new Reproductor(musica, { partes: [{ id: 'P1' }], alPasar: (c) => compases.push(c) })
  return { r, compases }
}
const notas = () => sonado.filter((s) => !s.golpe).map((s) => `${s.altura - 59}@${+(s.cuando - 0.12).toFixed(3)}`)
const golpes = () => sonado.filter((s) => s.golpe).map((s) => `${+(s.cuando - 0.12).toFixed(3)}${s.altura > 90 ? '!' : ''}`)

it('sin tramo toca de corrido y termina', () => {
  const { r, compases } = crear(obra([1, 2, 3]))
  r.tocar()
  pasar(13)
  expect(notas()).toEqual(['1@0', '2@4', '3@8'])
  expect(golpes()).toHaveLength(12)
  expect(compases).toEqual(['c1', 'c2', 'c3', undefined])
  expect(r.activo).toBe(false)
})

it('repite un tramo sin perder el pulso', () => {
  const { r, compases } = crear(obra([1, 2, 3, 4], 0.25))
  r.repetir([2, 3])
  r.tocar()
  pasar(20.3)
  // Dos compases de un segundo cada uno: diez vueltas en veinte segundos.
  expect(notas().slice(0, 20)).toEqual(Array.from({ length: 20 }, (_, i) => `${2 + (i % 2)}@${i}`))
  const tiempos = sonado.filter((s) => s.golpe).map((s) => s.cuando)
  expect(tiempos.slice(1).every((t, i) => Math.abs(t - tiempos[i]! - 0.25) < 1e-6)).toBe(true)
  expect(compases.slice(0, 5)).toEqual(['c2', 'c3', 'c2', 'c3', 'c2'])
  expect(r.activo).toBe(true)
})

it('un tramo más corto que el anticipo también se repite', () => {
  const { r } = crear(obra([1, 2], 0.05))
  r.repetir([1, 1])
  r.tocar()
  pasar(2)
  expect(notas().slice(0, 10)).toEqual(Array.from({ length: 10 }, (_, i) => `1@${+(i * 0.2).toFixed(3)}`))
})

it('una nota que sigue después del tramo se corta al final', () => {
  const m = obra([1, 2, 3])
  m.sonidos[0]!.duracion = 12
  const { r } = crear(m)
  r.repetir([1, 1])
  r.tocar()
  pasar(1)
  expect(sonado.find((s) => !s.golpe)!.hasta).toBeCloseTo(0.12 + 4 - 0.02 + 0.3)
})

it('cuenta un compás antes de empezar, en la primera vuelta o en todas', () => {
  const { r } = crear(obra([1, 2, 3], 0.25))
  r.repetir([2, 2])
  r.contar('primera')
  r.tocar(undefined, true)
  pasar(2.5)
  expect(notas().slice(0, 2)).toEqual(['2@1', '2@2'])
  expect(golpes().slice(0, 5)).toEqual(['0!', '0.25', '0.5', '0.75', '1!'])
  r.pausar()
  sonado = []
  hora = 0
  r.contar('todas')
  r.tocar(undefined, true)
  pasar(4.3)
  expect(notas()).toEqual(['2@1', '2@3'])
  expect(golpes().slice(0, 16)).toEqual(Array.from({ length: 16 }, (_, i) => `${i * 0.25}${i % 4 ? '' : '!'}`))
})

it('antes de un comienzo incompleto cuenta un compás y lo que falta', () => {
  const m = obra([1, 2])
  m.recorrido[0] = { ...m.recorrido[0]!, faltan: 3 }
  const { r } = crear(m)
  r.contar('primera')
  r.tocar(0, true)
  pasar(1)
  expect(golpes()).toEqual(['0!', '1', '2', '3', '4!', '5', '6'])
})

it('al seguir después de una pausa, la cuenta vuelve al comienzo del compás', () => {
  const { r } = crear(obra([1, 2, 3]))
  r.contar('primera')
  r.tocar(0)
  pasar(6)
  r.pausar()
  expect(r.posicion).toBeCloseTo(5.88)
  sonado = []
  r.tocar(undefined, true)
  expect(r.posicion).toBe(4)
})

it('cambiar la velocidad o la música no corta la repetición', () => {
  const { r } = crear(obra([1, 2, 3], 0.25))
  r.repetir([2, 2])
  r.tocar()
  pasar(1.5)
  r.cambiarVelocidad(2)
  pasar(1)
  r.cambiar(obra([1, 2, 3], 0.25))
  sonado = []
  pasar(3)
  expect(new Set(notas().map((n) => n[0]))).toEqual(new Set(['2']))
  expect(r.activo).toBe(true)
})

it('cambiar la velocidad durante la cuenta la empieza de nuevo', () => {
  const { r } = crear(obra([1, 2]))
  r.contar('primera')
  r.tocar(0, true)
  pasar(2)
  sonado = []
  r.cambiarVelocidad(2)
  expect(sonado.map((s) => +(s.cuando - 2.12).toFixed(3))).toEqual([0, 0.5, 1, 1.5])
})

it('al sacar el tramo sigue de largo', () => {
  const { r, compases } = crear(obra([1, 2, 3, 4]))
  r.repetir([1, 2])
  r.tocar()
  pasar(5)
  r.repetir(undefined)
  pasar(12)
  expect(notas()).toEqual(['1@0', '2@4', '3@8', '4@12'])
  expect(compases.at(-1)).toBe(undefined)
})

it('ir a un compás del tramo sigue repitiendo', () => {
  const { r } = crear(obra([1, 2, 3, 4], 0.25))
  r.repetir([2, 3])
  r.tocar()
  pasar(0.5)
  sonado = []
  r.irA('c3')
  pasar(2)
  expect(notas().map((n) => n[0]).slice(0, 3)).toEqual(['3', '2', '3'])
})

it('encuentra el tramo aunque haya repeticiones o compases ocultos', () => {
  const tramo = (compases: number[], t: Tramo) => ubicarTramo(obra(compases).recorrido, t)
  expect(tramo([1, 2, 3, 4], [2, 3])).toEqual({ desde: 4, hasta: 12 })
  // Del 1 al 4, con el 1 y el 2 repetidos: va derecho.
  expect(tramo([1, 2, 1, 2, 3, 4], [1, 4])).toEqual({ desde: 8, hasta: 24 })
  expect(tramo([1, 2, 1, 2, 3, 4], [1, 2])).toEqual({ desde: 0, hasta: 8 })
  // Con el 3 y el 4 ocultos, llega hasta donde se ve.
  expect(tramo([1, 2, 5], [2, 4])).toEqual({ desde: 4, hasta: 8 })
  expect(tramo([1, 2, 5], [3, 4])).toBe(undefined)
})

it('con límites toca solo esa parte, una vez, y avisa al llegar', () => {
  const { r, compases } = crear(obra([1, 2, 3, 4]))
  const avisos: string[] = []
  r.acompanante = { empezar: (cuando, lugar) => avisos.push(`${cuando.toFixed(2)} ${lugar}`), callar: () => avisos.push('callar') }
  r.limitar(4, 12)
  r.contar('primera')
  r.tocar(undefined, true)
  expect(r.comienzo).toBeCloseTo(4.12) // Cuatro golpes antes.
  pasar(13)
  expect(sonado.filter((s) => !s.golpe).map((s) => s.altura)).toEqual([61, 62])
  expect(compases).toEqual(['c2', 'c3', undefined])
  expect(r.activo).toBe(false)
  expect(r.posicion).toBe(4)
  expect(avisos).toEqual(['callar', '4.12 4', 'callar'])
})

describe('las notas del piano', () => {
  const audio = () => new AudioContext()
  const nodo = {} as AudioNode
  const listo = () => vi.advanceTimersByTimeAsync(0)

  it('pide las que va a usar al abrir y al cambiar de tono, una vez cada una', () => {
    const pedir = vi.mocked(piano.pedirGrabada)
    pedir.mockClear()
    const { r } = crear(obra([1, 2, 1, 2]))
    expect(pedir.mock.calls.map(([altura]) => altura)).toEqual([60, 61])
    r.cambiar(obra([5]))
    expect(pedir.mock.calls.map(([altura]) => altura)).toEqual([60, 61, 64])
  })

  it('si una llega tarde, entra donde ya tendría que ir', async () => {
    vi.mocked(piano.grabadaPara).mockReturnValueOnce(undefined)
    hora = 1
    new Sonidos(audio()).nota(nodo, 60, 1.1, 2)
    expect(sonado).toEqual([])
    hora = 1.5
    await listo()
    expect(sonado).toMatchObject([{ cuando: 1.5, altura: 60 }])
    expect(sonado[0]!.salto).toBeCloseTo(0.41)
  })

  it('si se cortó mientras tanto, no suena', async () => {
    vi.mocked(piano.grabadaPara).mockReturnValueOnce(undefined)
    const s = new Sonidos(audio())
    s.nota(nodo, 60, 1, 2)
    s.callar()
    await listo()
    expect(sonado).toEqual([])
  })

  it('si no se pudo leer, suena con el sonido de reemplazo', async () => {
    vi.mocked(piano.grabadaPara).mockReturnValueOnce(undefined)
    vi.mocked(piano.pedirGrabada).mockResolvedValueOnce(undefined)
    new Sonidos(audio()).nota(nodo, 67, 1, 2)
    await listo()
    expect(sonado).toMatchObject([{ cuando: 1, altura: 67 }])
  })

  it('al dar la nota dos veces seguidas suena solo la última', async () => {
    const d = new Diapason()
    void d.dar([60])
    void d.dar([64, 67])
    await listo()
    expect(sonado.map((s) => s.altura)).toEqual([64, 67])
    d.cerrar()
  })
})
