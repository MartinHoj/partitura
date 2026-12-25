import { expect, test } from 'vitest'
import { COLORES, FONDOS, resolver, type Aspecto } from './aspecto'
import css from './estilo.css?raw'

test('automático sigue a la tablet, y el papel blanco solo cambia la hoja', () => {
  const con = (cambio: Partial<Aspecto>): Aspecto => ({ tema: 'claro', color: 'azul', papelBlanco: false, ...cambio })
  expect(resolver(con({}), true)).toEqual({ app: 'claro', hoja: 'claro' })
  expect(resolver(con({ tema: 'sepia' }), true)).toEqual({ app: 'sepia', hoja: 'sepia' })
  expect(resolver(con({ tema: 'negro', papelBlanco: true }), false)).toEqual({ app: 'negro', hoja: 'claro' })
  expect(resolver(con({ tema: 'auto' }), true)).toEqual({ app: 'oscuro', hoja: 'oscuro' })
  expect(resolver(con({ tema: 'auto' }), false)).toEqual({ app: 'claro', hoja: 'claro' })
})

/** Las variables que valen para un elemento con esos atributos, en el orden del archivo. */
function variables(atributos: string[]): Record<string, string> {
  const v: Record<string, string> = {}
  for (const [, selector, cuerpo] of css.matchAll(/^([^\n{}]*\[data-[^\n{}]*|:root) \{([^}]*)\}/gm)) {
    const vale = selector!.split(/, (?![^(]*\))/).some((s) => s === ':root' || atributos.includes(s) || (s.startsWith(':root:is(') && atributos.some((a) => s.includes(a))))
    if (vale) for (const m of cuerpo!.matchAll(/--([\w-]+): ([^;]+);/g)) v[m[1]!] = m[2]!
  }
  return v
}

function rgb(valor: string, v: Record<string, string>): number[] {
  const otra = /^var\(--([\w-]+)\)$/.exec(valor)
  if (otra) return rgb(v[otra[1]!]!, v)
  const mezcla = /^color-mix\(in srgb, (.+) (\d+)%, (.+)\)$/.exec(valor)
  if (mezcla) return mezclar(rgb(mezcla[1]!, v), rgb(mezcla[3]!, v), Number(mezcla[2]) / 100)
  const h = valor.length === 4 ? [...valor.slice(1)].map((c) => c + c).join('') : valor.slice(1)
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
}
const mezclar = (a: number[], b: number[], parte: number) => a.map((x, i) => x * parte + b[i]! * (1 - parte))
function luz(c: number[]): number {
  const [r, v, a] = c.map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number]
  return 0.2126 * r + 0.7152 * v + 0.0722 * a
}
const contraste = (a: number[], b: number[]) => (Math.max(luz(a), luz(b)) + 0.05) / (Math.min(luz(a), luz(b)) + 0.05)

const casos = Object.keys(FONDOS).flatMap((f) => Object.keys(COLORES).map((c) => [f, c] as const))
test.each(casos)('se lee bien con fondo %s y color %s', (fondo, color) => {
  const v = variables([`[data-fondo='${fondo}']`, `[data-hoja='${fondo}']`, `[data-color='${color}']`])
  const pares = [
    ['texto', 'fondo'], ['texto', 'ventana'], ['texto', 'control'], ['texto', 'mesa'], ['texto', 'info'], ['tenue', 'fondo'], ['tenue', 'control'],
    ['titulo', 'control'], ['peligro', 'control'], ['peligro', 'fondo'], ['peligro', 'peligro-fondo'],
    ['tinta', 'papel'], ['tinta-tenue', 'papel'], ['marca', 'papel'], ['elegida', 'papel'],
  ] as const
  for (const [a, b] of pares) expect(contraste(rgb(v[a]!, v), rgb(v[b]!, v)), `${a} sobre ${b}`).toBeGreaterThan(4.5)
  expect(contraste([255, 255, 255], rgb(v.principal!, v)), 'botón elegido').toBeGreaterThan(4.5)
  const resaltado = mezclar(rgb(v.resaltador!, v), rgb(v.papel!, v), Number(v.resaltado))
  expect(contraste(rgb(v.tinta!, v), resaltado), 'letra resaltada').toBeGreaterThan(4.5)
})

test('cada fondo y cada color tienen sus colores', () => {
  const vistos = casos.map(([f, c]) => {
    const v = variables([`[data-fondo='${f}']`, `[data-hoja='${f}']`, `[data-color='${c}']`])
    return `${v.fondo} ${v.papel} ${rgb(v.principal!, v)}`
  })
  expect(new Set(vistos).size).toBe(20)
})
