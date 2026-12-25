import 'fake-indexeddb/auto'
import { afterEach, expect, it, vi } from 'vitest'
import { analizar, crearGolpe, guardarAtraso, leerAtraso } from './atraso'
import * as datos from './datos'
import type { Grabacion } from './datos'
import { cabeceraWav, cortarCuadros, crearCodificador, MUESTRAS_POR_TROZO, pegar } from './formatoDeVoz'
import { exportarVoz } from './toma'
import { alcance, segundoDe } from './voz'

const RITMO = 48_000

afterEach(() => vi.unstubAllGlobals())

const grabacion = (cambio: Partial<Grabacion> = {}): Grabacion => ({
  id: crypto.randomUUID(), obraId: 'o1', creada: 1, duracion: 13, formato: 'pcm', muestreo: RITMO, relleno: 0, pico: 0.5, antes: 2.5, atraso: 0.3, ajuste: 0,
  musica: { semitonos: 0, desde: 8, compas: 'c3', velocidad: 2, pulso: 120 }, ...cambio,
})

/** Una sala con ruido donde cada golpe llega con la demora que se le dice. */
function sala(horas: number[], demoras: number[], fuerza: number, ruido: number) {
  let semilla = 7
  const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647) * 2 - 1
  const x = Float32Array.from({ length: RITMO * (horas.at(-1)! + 1.2) }, () => azar() * ruido)
  const golpe = crearGolpe(RITMO)
  horas.forEach((h, i) => golpe.forEach((v, k) => { x[Math.round((h + demoras[i]!) * RITMO) + k]! += v * fuerza }))
  return x
}
const HORAS = [0.5, 1.3, 2.1, 2.9, 3.7, 4.5, 5.3, 6.1]

it('mide el atraso aunque los golpes se oigan bajo y haya ruido', () => {
  const a = analizar(sala(HORAS, HORAS.map((_, i) => 0.21 + (i % 2) * 0.004), 0.05, 0.01), RITMO, HORAS)!
  expect(a.segundos).toBeCloseTo(0.212, 2)
  expect(a.variacion).toBeCloseTo(0.004, 3)
})

it('un golpe perdido no cambia la medida', () => {
  const demoras = HORAS.map(() => 0.35)
  const x = sala(HORAS, demoras, 0.2, 0.005)
  x.fill(0, 1.3 * RITMO, 2 * RITMO)
  expect(analizar(x, RITMO, HORAS)?.segundos).toBeCloseTo(0.35, 3)
})

it('si no se oye, o el atraso cambia mucho, no inventa', () => {
  expect(analizar(sala(HORAS, HORAS.map(() => 0.2), 0, 0.01), RITMO, HORAS)).toBeUndefined()
  expect(analizar(new Float32Array(RITMO * 8), RITMO, HORAS)).toBeUndefined()
  expect(analizar(sala(HORAS, HORAS.map((_, i) => 0.1 + i * 0.03), 0.2, 0.005), RITMO, HORAS)).toBeUndefined()
})

it('usa lo medido con otra salida, menos con Bluetooth', () => {
  const guardado = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (c: string) => guardado.get(c) ?? null, setItem: (c: string, v: string) => guardado.set(c, v) })
  expect(leerAtraso('cable')).toBeUndefined()
  guardarAtraso('parlante', { segundos: 0.2, variacion: 0 })
  expect(leerAtraso('cable')?.segundos).toBe(0.2)
  expect(leerAtraso('bluetooth')).toBeUndefined()
  guardarAtraso('cable', { segundos: 0.19, variacion: 0 })
  expect(leerAtraso('cable')?.segundos).toBe(0.19)
  expect(leerAtraso('parlante')?.segundos).toBe(0.2)
})

it('encuentra en la grabación lo que se cantó en cada lugar de la obra', () => {
  const g = grabacion()
  // La primera nota se cantó 2,5 segundos después de empezar a grabar, y llegó 0,3 más tarde.
  expect(segundoDe(g, 8)).toBeCloseTo(2.8)
  // Al doble de velocidad, 4 segundos de la obra son 2 de grabación.
  expect(segundoDe(g, 12)).toBeCloseTo(4.8)
  expect(segundoDe({ ...g, ajuste: 0.1 }, 8)).toBeCloseTo(2.9)
  expect(alcance(g).desde).toBe(8)
  expect(alcance(g).hasta).toBeCloseTo(8 + 10.2 * 2)
  expect(segundoDe(grabacion({ musica: undefined }), 5)).toBeCloseTo(7.8)
})

/** Un cuadro de AAC de mentira, con el largo escrito como lo pide el formato. */
function cuadro(largo: number, relleno: number) {
  const c = new Uint8Array(largo).fill(relleno)
  c.set([0xff, 0xf1, 0x4c, 0x40 | (largo >> 11), (largo >> 3) & 0xff, ((largo & 7) << 5) | 0x1f, 0xfc])
  return c
}

it('separa los cuadros de un trozo y no se confunde con uno cortado', () => {
  const cuadros = [cuadro(250, 1), cuadro(9, 2), cuadro(700, 3)]
  expect(cortarCuadros(pegar(cuadros))).toEqual(cuadros)
  expect(cortarCuadros(pegar(cuadros).subarray(0, 600))).toEqual(cuadros.slice(0, 2))
  expect(cortarCuadros(new Uint8Array(40))).toEqual([])
})

it('sin compresor guarda trozos completos, y al final lo que falta', async () => {
  const trozos: Uint8Array[] = []
  const c = await crearCodificador(RITMO, (t) => trozos.push(t), () => undefined)
  expect(c.formato).toBe('pcm')
  for (let i = 0; i < 300; i++) c.sumar(new Float32Array(1024).fill(2)) // Más fuerte que el máximo: se recorta.
  await c.terminar()
  expect(trozos.map((t) => t.length)).toEqual([MUESTRAS_POR_TROZO * 2, (300 * 1024 - MUESTRAS_POR_TROZO) * 2])
  expect(new Int16Array(trozos[0]!.slice(0, 4).buffer)).toEqual(new Int16Array([0x7fff, 0x7fff]))
})

it('manda la voz desde que empieza la música, no desde la cuenta previa', async () => {
  const g = grabacion({ duracion: 2 + 1, antes: 1.5, atraso: 0.3 })
  // Cada muestra vale su segundo × 1000, para reconocer dónde se cortó.
  const todo = Int16Array.from({ length: 3 * RITMO }, (_, i) => Math.floor((i / RITMO) * 1000))
  const bytes = new Uint8Array(todo.buffer)
  await datos.guardarTrozo(g, 0, bytes.slice(0, RITMO * 2))
  await datos.guardarTrozo(g, 1, bytes.slice(RITMO * 2))
  const salio: Uint8Array[] = []
  await exportarVoz(g, async (t) => void salio.push(t))
  const archivo = pegar(salio as Uint8Array<ArrayBuffer>[])
  expect(new TextDecoder().decode(archivo.slice(0, 4))).toBe('RIFF')
  const v = new DataView(archivo.buffer)
  expect(v.getUint32(40, true)).toBe(archivo.length - 44)
  expect(v.getInt16(44, true)).toBe(1500) // 1,5 + 0,3 de atraso, con 0,3 de aire.
})

it('la cabecera de WAV dice el ritmo y el largo', () => {
  const v = new DataView(cabeceraWav(1000, 44_100).buffer)
  expect([v.getUint32(4, true), v.getUint32(24, true), v.getUint32(28, true), v.getUint32(40, true)]).toEqual([1036, 44_100, 88_200, 1000])
})

it('borrar una grabación no toca las demás, y eliminar la obra las borra todas', async () => {
  const obra = await datos.crearObra({ titulo: 'Ave', autor: '', version: 'digital', contenido: '<a/>' })
  const [a, b, ajena] = [grabacion({ obraId: obra.id, creada: 1 }), grabacion({ obraId: obra.id, creada: 2 }), grabacion({ obraId: 'otra' })]
  for (const g of [a, b, ajena]) for (const n of [0, 1]) await datos.guardarTrozo(g, n, new Uint8Array([n]))
  expect((await datos.listarGrabaciones(obra.id)).map((g) => g.id)).toEqual([b.id, a.id])
  await datos.borrarGrabacion(a.id)
  expect(await datos.leerTrozo(a.id, 1)).toBeUndefined()
  expect(await datos.leerTrozo(b.id, 1)).toEqual(new Uint8Array([1]))
  await datos.eliminarObra(obra.id)
  expect(await datos.listarGrabaciones(obra.id)).toEqual([])
  expect(await datos.leerTrozo(b.id, 0)).toBeUndefined()
  expect(await datos.leerTrozo(ajena.id, 0)).toEqual(new Uint8Array([0]))
})
