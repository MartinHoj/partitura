import { expect, test } from 'vitest'
import { resolver } from './aspecto'
import css from './estilo.css?raw'

test('automático sigue a la tablet, y el papel blanco solo cambia la hoja', () => {
  expect(resolver({ tema: 'claro', papelBlanco: false }, true)).toEqual({ app: false, hoja: false })
  expect(resolver({ tema: 'oscuro', papelBlanco: false }, false)).toEqual({ app: true, hoja: true })
  expect(resolver({ tema: 'oscuro', papelBlanco: true }, false)).toEqual({ app: true, hoja: false })
  expect(resolver({ tema: 'auto', papelBlanco: false }, true)).toEqual({ app: true, hoja: true })
  expect(resolver({ tema: 'auto', papelBlanco: false }, false)).toEqual({ app: false, hoja: false })
})

const variables = (selector: string) => {
  const bloque = css.slice(css.indexOf(`${selector} {`)).split('}')[0]!
  return Object.fromEntries([...bloque.matchAll(/--([\w-]+): ([^;]+);/g)].map((m) => [m[1]!, m[2]!]))
}
const claro = variables(':root')
const temas = {
  claro,
  oscuro: { ...claro, ...variables(':root[data-oscura]'), ...variables(':root[data-hoja-oscura]') },
  'oscuro con papel blanco': { ...claro, ...variables(':root[data-oscura]') },
}

function rgb(hex: string): number[] {
  const h = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(1)
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
}
function luz(c: number[]): number {
  const [r, v, a] = c.map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number]
  return 0.2126 * r + 0.7152 * v + 0.0722 * a
}
const contraste = (a: number[], b: number[]) => (Math.max(luz(a), luz(b)) + 0.05) / (Math.min(luz(a), luz(b)) + 0.05)

test.each(Object.entries(temas))('se lee bien en el tema %s', (_, t) => {
  const pares = [
    ['texto', 'fondo'], ['texto', 'ventana'], ['texto', 'control'], ['texto', 'mesa'], ['texto', 'info'], ['tenue', 'fondo'], ['tenue', 'control'],
    ['titulo', 'control'], ['peligro', 'control'], ['peligro', 'fondo'], ['peligro', 'peligro-fondo'],
    ['tinta', 'papel'], ['tinta-tenue', 'papel'], ['marca', 'papel'], ['elegida', 'papel'],
  ] as const
  for (const [a, b] of pares) expect(contraste(rgb(t[a]!), rgb(t[b]!)), `${a} sobre ${b}`).toBeGreaterThan(4.5)
  expect(contraste([255, 255, 255], rgb(t.principal!)), 'botón elegido').toBeGreaterThan(4.5)
  // La letra resaltada se lee, y el resaltado se distingue del papel.
  const [amarillo, papel, fuerza] = [rgb(t.resaltador!), rgb(t.papel!), Number(t.resaltado)]
  const resaltado = amarillo.map((x, i) => x * fuerza + papel[i]! * (1 - fuerza))
  expect(contraste(rgb(t.tinta!), resaltado), 'letra resaltada').toBeGreaterThan(4.5)
})
