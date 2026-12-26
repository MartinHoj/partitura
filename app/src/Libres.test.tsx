// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Libre } from './catalogo'

const cancion = (titulo: string, autor: string, mas: Partial<Libre> = {}): Libre =>
  ({ titulo, autor, orden: autor.split(' ').reverse().join(', '), idiomas: ['de'], voces: 'voz y piano', ruta: `${autor}/${titulo}/lc1.mxl`, ...mas })
const MUCHAS = Array.from({ length: 70 }, (_, i) => cancion(`Lied ${i + 1}`, 'Franz Schubert'))
const canciones = [cancion('Liebst du', 'Clara Wieck'), ...MUCHAS, cancion('Dúo', 'Fanny Hensel', { varias: true, idiomas: ['fr'], voces: 'voz 1, voz 2 y piano', ciclo: 'Op.1, n.º 2', letra: 'anónimo' })]
const alTraer = vi.fn(async (_a: File, _c: Libre): Promise<string[]> => [])
const verCentrado = vi.fn(function (this: HTMLElement) { centrados.push(this.dataset.cual!) })
let centrados: string[] = []
let bajar: () => Promise<Response>
let raiz: Root | undefined

beforeEach(() => {
  vi.resetModules() // Cada prueba empieza sin la búsqueda de la anterior.
  alTraer.mockReset().mockResolvedValue([])
  centrados = []
  bajar = async () => new Response('zip')
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', (url: string) => (url === 'libres.json' ? Promise.resolve(Response.json({ origen: 'https://x/', canciones })) : bajar()))
  Element.prototype.scrollIntoView = verCentrado as never
  Element.prototype.scrollTo = vi.fn() as never
})
afterEach(async () => {
  await act(async () => raiz?.unmount())
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

async function mostrar() {
  await act(async () => raiz?.unmount())
  const { Libres } = await import('./Libres')
  raiz = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () => raiz!.render(<Libres ocupada={false} alTraer={alTraer} />))
  await act(async () => new Promise((r) => setTimeout(r)))
}
const boton = (t: string) => [...document.querySelectorAll('button')].find((b) => b.textContent!.startsWith(t))!
const tocar = (t: string) => act(async () => { boton(t).click(); await new Promise((r) => setTimeout(r)) })
const escribir = (t: string) => act(async () => {
  const campo = document.querySelector('input')!
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(campo, t)
  campo.dispatchEvent(new Event('input', { bubbles: true }))
})
const lista = () => [...document.querySelectorAll('.obra strong')].map((e) => e.textContent)

it('empieza por los autores, y al elegir uno muestra sus canciones de a tandas', async () => {
  await mostrar()
  expect(document.querySelector('[role=status]')!.textContent).toBe('72 canciones')
  expect(lista()).toEqual(['Hensel, Fanny', 'Schubert, Franz', 'Wieck, Clara'])
  await tocar('Schubert, Franz')
  expect(lista()).toHaveLength(60)
  await tocar('Ver más')
  expect(lista()).toHaveLength(70)
  await tocar('Franz Schubert ✕')
  expect(lista()).toHaveLength(3)
  expect(centrados).toEqual(['Franz Schubert'])
})

it('busca, filtra y cuenta cómo es cada canción', async () => {
  await mostrar()
  await escribir('duo')
  expect(document.querySelector('.obra')!.textContent).toBe('DúoFanny Hensel · Op.1, n.º 2 · letra: anónimo · francés · voz 1, voz 2 y piano')
  await escribir('')
  await tocar('Varias voces')
  expect(lista()).toEqual(['Hensel, Fanny'])
  await escribir('zzz')
  expect(document.querySelector('[role=status]')!.textContent).toBe('Ninguna canción coincide.')
  expect([...document.querySelectorAll<HTMLAnchorElement>('.otros a')].map((a) => a.href)).toEqual([expect.stringContaining('search=zzz'), expect.stringContaining('imslp.org%20zzz')])
})

it('al tocar una la trae y la entrega; al volver sigue en el mismo lugar', async () => {
  await mostrar()
  await escribir('liebst')
  await tocar('Liebst du')
  expect(alTraer).toHaveBeenCalledTimes(1)
  expect(alTraer.mock.calls[0]![0].name).toBe('Liebst du.mxl')
  expect(alTraer.mock.calls[0]![1].autor).toBe('Clara Wieck')
  await mostrar()
  expect(document.querySelector('input')!.value).toBe('liebst')
  expect(centrados).toEqual(['Clara Wieck/Liebst du/lc1.mxl'])
})

it('mientras la trae no deja tocar otra, y si falla lo dice junto a esa canción', async () => {
  let fallar!: () => void
  bajar = () => new Promise((_, no) => { fallar = () => no(new TypeError()) })
  await mostrar()
  await escribir('lied 1')
  await tocar('Lied 1')
  expect(document.querySelector('.obra span')!.textContent).toBe('Agregando…')
  expect([...document.querySelectorAll<HTMLButtonElement>('.obra')].every((b) => b.disabled)).toBe(true)
  await act(async () => { fallar(); await new Promise((r) => setTimeout(r)) })
  expect(document.querySelector('.obra + [role=alert]')!.textContent).toMatch('Fijate si hay internet')
  expect(alTraer).not.toHaveBeenCalled()
  expect(boton('Lied 1').disabled).toBe(false)
})

it('muestra lo que salió mal al agregarla', async () => {
  alTraer.mockResolvedValue(['No hay espacio.'])
  await mostrar()
  await escribir('liebst')
  await tocar('Liebst du')
  expect(document.querySelector('[role=alert]')!.textContent).toBe('No hay espacio.')
})
