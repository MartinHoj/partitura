// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Lectura } from './datos'
import { LectorDigital } from './LectorDigital'

const COMPASES = 24
/** Cuántos compases entran en una hoja: cambia cuando los botones ocupan más o menos. */
let porHoja = 8
let ancladas: string[] = []

vi.mock('./useMedidas', () => ({ useMedidas: () => [{ current: null }, medidas] }))
vi.mock('./Hoja', () => ({ Hoja: ({ children }: { children: unknown }) => children }))
vi.mock('./anclas', () => ({
  leerCajas: (hoja: Element) => [...hoja.querySelectorAll('g.measure')].map((g) => ({ compas: g.id, pentagrama: 0, x: 0, y: 0, ancho: 1, alto: 1 })),
  masCercana: () => undefined,
}))
vi.mock('./motor', () => {
  // Como el motor de verdad: una sola partitura abierta, y responde de a uno y en orden.
  let abierta = 0
  let cola: Promise<unknown> = Promise.resolve()
  const enOrden = <T,>(f: () => T) => (cola = cola.then(() => new Promise((r) => setTimeout(r, 5))).then(f)) as Promise<T>
  const pagina = (compas: string) => Math.ceil(Number(compas.slice(1)) / abierta) || 1
  return {
    abrir: (_: string, vista: { alto: number }, compas: string) => {
      ancladas.push(compas)
      return enOrden(() => ((abierta = vista.alto), { pagina: pagina(compas), paginas: Math.ceil(COMPASES / abierta), ms: 0 }))
    },
    buscarPagina: (compas: string) => enOrden(() => pagina(compas)),
    dibujar: (n: number) => enOrden(() => ({
      ms: 0,
      svg: Array.from({ length: Math.min(abierta, COMPASES - (n - 1) * abierta) }, (_, i) => `<g class="measure" id="c${(n - 1) * abierta + i + 1}"></g>`).join(''),
    })),
  }
})

let medidas = { ancho: 1, alto: porHoja }
let raiz: Root
let lugar: HTMLElement
const leidos: Partial<Lectura>[] = []

type Estado = { senalado?: string; eligiendo?: boolean }
const XML = '<score-partwise><part-list><score-part id="P1"><part-name>Voz</part-name></score-part></part-list><part id="P1"></part></score-partwise>'
const nada = () => undefined

/** Dibuja con ese estado y esos compases por hoja, sin esperar a que termine. */
function poner(estado: Estado = {}, entran = porHoja) {
  if (entran !== porHoja) medidas = { ancho: 1, alto: (porHoja = entran) }
  const lectura = { version: 'digital', tamano: 40, semitonos: 0, compas: recordado } as Lectura
  act(() => raiz.render(
    <LectorDigital
      musicxml={XML} dudosos={[]} lectura={lectura} herramienta="leer" simbolo="respiracion" marcas={[]} alTocarCompas={estado.eligiendo ? nada : undefined}
      alLeer={(c) => leidos.push(c)} alFallar={(m) => { throw new Error(m) }} alCronometrar={nada} alTrazar={nada} alMover={nada} alEscribir={nada} alBorrar={nada} alMedir={nada}
      {...estado}
    />,
  ))
}
let recordado = 'c1'
/** De a poco: cada respuesta del motor dispara la que sigue. */
const esperar = async (pasos = 30) => { for (let i = 0; i < pasos; i++) await act(() => vi.advanceTimersByTimeAsync(2)) }
const aLaVista = () => [...lugar.querySelectorAll('g.measure')].map((g) => g.id)
const tecla = (key: string) => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })) })

beforeEach(() => {
  vi.useFakeTimers()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  medidas = { ancho: 1, alto: (porHoja = 8) }
  recordado = 'c1'
  ancladas = []
  leidos.length = 0
  lugar = document.body.appendChild(document.createElement('div'))
  raiz = createRoot(lugar)
})
afterEach(async () => {
  act(() => raiz.unmount())
  await vi.runAllTimersAsync()
  lugar.remove()
  vi.useRealTimers()
})

it('al repetir un tramo muestra el compás que suena, aunque recuerde otro más adelante', async () => {
  recordado = 'c6'
  poner()
  await esperar()
  poner({ eligiendo: true, senalado: 'c1' })
  await esperar()
  // Se eligió el último compás: empieza a sonar el primero y los botones ocupan más.
  poner({ senalado: 'c1' })
  poner({ senalado: 'c1' }, 4)
  await esperar()
  expect(aLaVista()).toContain('c1')
})

it('sigue lo que suena si la hoja se rearma justo cuando pasa de compás', async () => {
  recordado = 'c3'
  poner({ senalado: 'c4' })
  await esperar()
  // Pasa al 5 mientras se rearma: en la hoja vieja estaba a la vista, en la nueva no.
  poner({ senalado: 'c4' }, 4)
  await esperar(1)
  poner({ senalado: 'c5' })
  await esperar()
  expect(aLaVista()).toContain('c5')
})

it('al dejar de escuchar se queda donde sonaba', async () => {
  recordado = 'c8'
  poner({ senalado: 'c5' })
  await esperar()
  poner({}, 7)
  await esperar()
  expect(aLaVista()).toContain('c5')
  expect(leidos.at(-1)).toEqual({ compas: 'c5' })
})

it('dar vuelta la página a mano no la trae de vuelta, ni al rearmar la hoja', async () => {
  poner({ senalado: 'c2' })
  await esperar()
  tecla('PageDown')
  await esperar()
  expect(aLaVista()).toContain('c9')
  poner({ senalado: 'c2' }, 4)
  await esperar()
  expect(aLaVista()).toContain('c9')
  // Recién la mueve el compás que sigue.
  poner({ senalado: 'c3' })
  await esperar()
  expect(aLaVista()).toContain('c3')
})

it('querer pasar más allá de la primera página no deja de seguir lo que suena', async () => {
  recordado = 'c6'
  poner({ senalado: 'c1' })
  await esperar()
  tecla('PageUp')
  poner({ senalado: 'c1' }, 4)
  await esperar()
  expect(aLaVista()).toContain('c1')
})

it('sin escuchar, agrandar y achicar vuelve al mismo lugar', async () => {
  recordado = 'c6'
  poner()
  await esperar()
  poner({}, 4)
  await esperar()
  expect(aLaVista()).toContain('c6')
  poner({}, 8)
  await esperar()
  expect(aLaVista()).toContain('c6')
  expect(ancladas).toEqual(['c6', 'c6', 'c6'])
  expect(leidos).toEqual([])
})
