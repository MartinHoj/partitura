import { expect, test } from 'vitest'
import { INSTRUCTIVO, leerInstructivo, TEMAS, type Trozo } from './instructivo'

const plano = (trozos: Trozo[]) => trozos.map((t) => (typeof t === 'string' ? t : 'negrita' in t ? t.negrita : t.codigo)).join('')

test('arma títulos, listas, tablas y negrita', () => {
  const secciones = leerInstructivo('# Uno\n\nHola **vos** y `x`.\n\n## Dos\n\n1. a\n2. b\n\n- c\n\n| P | Q |\n|---|---|\n| **r** | s |\n')
  expect(secciones).toEqual([
    { nivel: 1, titulo: 'Uno', bloques: [{ tipo: 'parrafo', trozos: ['Hola ', { negrita: 'vos' }, ' y ', { codigo: 'x' }, '.'] }] },
    {
      nivel: 2, titulo: 'Dos', bloques: [
        { tipo: 'lista', numerada: true, items: [['a'], ['b']] },
        { tipo: 'lista', numerada: false, items: [['c']] },
        { tipo: 'tabla', filas: [[['P'], ['Q']], [[{ negrita: 'r' }], ['s']]] },
      ],
    },
  ])
})

test('una captura que no existe se avisa al armar la app', () => {
  expect(() => leerInstructivo('# A\n\n<img src="capturas/no-esta.png" width="300" alt="x">')).toThrow('no-esta.png')
})

test('cada tema de la ayuda tiene su título en el instructivo', () => {
  const titulos = INSTRUCTIVO.map((s) => s.titulo)
  for (const titulo of Object.values(TEMAS)) expect(titulos).toContain(titulo)
  expect(new Set(titulos).size).toBe(titulos.length)
})

test('del instructivo real no queda Markdown sin interpretar', () => {
  const textos = INSTRUCTIVO.flatMap((s) => [s.titulo, ...s.bloques.flatMap((b) => {
    if (b.tipo === 'parrafo') return [plano(b.trozos)]
    if (b.tipo === 'lista') return b.items.map(plano)
    if (b.tipo === 'tabla') return b.filas.flat().map(plano)
    expect(b.capturas.length).toBeGreaterThan(0)
    return b.capturas.map((c) => c.descripcion)
  })])
  expect(textos.length).toBeGreaterThan(60)
  expect(textos.filter((t) => !t || /[*`<>[\]|#]/.test(t))).toEqual([])
})
