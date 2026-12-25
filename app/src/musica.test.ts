// @vitest-environment jsdom
import { expect, it } from 'vitest'
import ejemplo from '../public/ejemplos/himno-a-la-alegria.musicxml?raw'
import { identificar } from './importar'
import { leerMusica, recorrer } from './musica'

const nota = (paso: string, octava: number, duracion: number, mas = '') =>
  `<note>${mas.includes('<chord/>') ? '<chord/>' : ''}<pitch><step>${paso}</step><octave>${octava}</octave></pitch><duration>${duracion}</duration>${mas.replace('<chord/>', '')}</note>`
const partitura = (...partes: string[][]) =>
  new DOMParser().parseFromString(identificar(`<score-partwise>${partes.map((cs, i) => `<part id="P${i + 1}">${cs.map((c) => `<measure>${c}</measure>`).join('')}</part>`).join('')}</score-partwise>`), 'application/xml')
const DIV = '<attributes><divisions>2</divisions></attributes>'
const resumir = (m: ReturnType<typeof leerMusica>) => m.sonidos.map((s) => `${s.parte} ${s.altura} ${+s.inicio.toFixed(3)}+${+s.duracion.toFixed(3)}`)
const tempo = (n: number) => `<direction><sound tempo="${n}"/></direction>`

it('lee acordes, voces simultáneas y silencios', () => {
  const m = leerMusica(partitura(
    [DIV + tempo(60) + nota('C', 4, 2) + nota('E', 4, 2, '<chord/>') + '<note><rest/><duration>2</duration></note>' + nota('G', 4, 4) + '<backup><duration>8</duration></backup>' + nota('C', 3, 8)],
    ['<attributes><divisions>1</divisions><transpose><chromatic>-2</chromatic></transpose></attributes><forward><duration>1</duration></forward>' + nota('D', 4, 3)],
  ))
  expect(resumir(m)).toEqual(['P1 60 0+1', 'P1 64 0+1', 'P1 48 0+4', 'P2 60 1+3', 'P1 67 2+2'])
  expect(m).toMatchObject({ pulso: 60, duracion: 4, recorrido: [{ compas: 'c1', inicio: 0, duracion: 4 }] })
})

it('une las notas ligadas, aunque crucen de compás', () => {
  const m = leerMusica(partitura([
    DIV + tempo(60) + nota('C', 4, 4, '<tie type="start"/>'),
    nota('C', 4, 2, '<tie type="stop"/><tie type="start"/>') + nota('C', 4, 2, '<tie type="stop"/>'),
    nota('C', 4, 4),
  ]))
  expect(resumir(m)).toEqual(['P1 60 0+4', 'P1 60 4+2'])
})

it('cambia de velocidad donde está escrito', () => {
  const metronomo = '<direction><direction-type><metronome><beat-unit>quarter</beat-unit><beat-unit-dot/><per-minute>80</per-minute></metronome></direction-type></direction>'
  const m = leerMusica(partitura([DIV + tempo(60) + nota('C', 4, 4), nota('D', 4, 2) + metronomo + nota('E', 4, 4)]))
  expect(resumir(m)).toEqual(['P1 60 0+2', 'P1 62 2+1', 'P1 64 3+1'])
  expect(leerMusica(partitura([DIV + nota('C', 4, 2)])).pulso).toBe(80)
})

it('sigue repeticiones, casillas, D.C. al Fine y D.S. a la Coda', () => {
  const orden = (...s: Parameters<typeof recorrer>[0]) => recorrer(s).map((i) => i + 1).join(' ')
  expect(orden({}, { abre: true }, { cierra: 2 }, {})).toBe('1 2 3 2 3 4')
  expect(orden({}, { cierra: 3 }, { cierra: 2 })).toBe('1 2 1 2 1 2 3 3')
  const [una, dos] = [{ vueltas: [1], desde: 1 }, { vueltas: [2], desde: 3 }]
  expect(orden({}, { casilla: una }, { casilla: una, finDeCasilla: true, cierra: 2 }, { casilla: dos, finDeCasilla: true }, {}, { cierra: 2 })).toBe('1 2 3 1 4 5 6 5 6')
  expect(orden({}, { fine: true }, { salta: 'principio' })).toBe('1 2 3 1 2')
  expect(orden({}, { segno: true }, { aCoda: true }, { salta: 'segno' }, { coda: true }, {})).toBe('1 2 3 4 2 3 5 6')
  expect(orden({}, { casilla: una, finDeCasilla: true, cierra: 2 }, { casilla: dos, finDeCasilla: true, salta: 'principio' })).toBe('1 2 1 3 1 3')
})

it('no toca los compases ocultos', () => {
  const m = leerMusica(partitura([DIV + tempo(60) + nota('C', 4, 2), nota('D', 4, 2), nota('E', 4, 2)]), (n) => n === 2)
  expect(resumir(m)).toEqual(['P1 60 0+1', 'P1 64 1+1'])
  expect(m.recorrido.map((p) => p.compas)).toEqual(['c1', 'c3'])
})

it('lee el ejemplo entero', () => {
  const xml = identificar(ejemplo)
  const m = leerMusica(new DOMParser().parseFromString(xml, 'application/xml'))
  expect(m.recorrido.length).toBeGreaterThan(8)
  expect(m.sonidos.length).toBeGreaterThan(100)
  expect(m.sonidos.every((s) => s.altura > 20 && s.altura < 110 && s.duracion > 0 && s.inicio + s.duracion <= m.duracion + 0.01)).toBe(true)
})
