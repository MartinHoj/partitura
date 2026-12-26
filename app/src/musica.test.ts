// @vitest-environment jsdom
import { expect, it } from 'vitest'
import ejemplo from '../public/ejemplos/himno-a-la-alegria.musicxml?raw'
import { identificar } from './importar'
import { buscarEntrada, leerComoSuena, leerMusica, recorrer } from './musica'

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

const CIFRA = (n: string, d: number) => `<attributes><divisions>2</divisions><time><beats>${n}</beats><beat-type>${d}</beat-type></time></attributes>`
const golpes = (m: ReturnType<typeof leerMusica>) => m.pulsos.map((p) => `${+p.inicio.toFixed(3)}${p.fuerte ? '!' : ''}`).join(' ')

it('marca los pulsos de cada cifra, y el cambio a mitad de obra', () => {
  // En negra = 60, cada negra dura un segundo.
  const redonda = nota('C', 4, 8)
  expect(golpes(leerMusica(partitura([CIFRA('4', 4) + tempo(60) + redonda])))).toBe('0! 1 2 3')
  expect(golpes(leerMusica(partitura([CIFRA('3', 4) + tempo(60) + nota('C', 4, 6), nota('C', 4, 6)])))).toBe('0! 1 2 3! 4 5')
  expect(golpes(leerMusica(partitura([CIFRA('6', 8) + tempo(60) + nota('C', 4, 6), nota('C', 4, 6)])))).toBe('0! 1.5 3! 4.5')
  expect(golpes(leerMusica(partitura([CIFRA('3', 8) + tempo(60) + nota('C', 4, 3)])))).toBe('0! 0.5 1')
  expect(golpes(leerMusica(partitura([CIFRA('2', 2) + tempo(60) + redonda])))).toBe('0! 2')
  expect(golpes(leerMusica(partitura([CIFRA('3+2', 8) + tempo(60) + nota('C', 4, 5)])))).toBe('0! 0.5 1 1.5 2')
  expect(golpes(leerMusica(partitura([CIFRA('4', 4) + tempo(60) + redonda, CIFRA('3', 4) + nota('C', 4, 6), nota('C', 4, 6)])))).toBe('0! 1 2 3 4! 5 6 7! 8 9')
  // Sin cifra, vale el largo del compás.
  expect(golpes(leerMusica(partitura([DIV + tempo(60) + nota('C', 4, 6)])))).toBe('0! 1 2')
})

it('un comienzo incompleto cuenta desde el final del compás', () => {
  const m = leerMusica(partitura([CIFRA('4', 4) + tempo(60) + nota('G', 4, 2), nota('C', 4, 8), nota('C', 4, 6)]))
  expect(golpes(m)).toBe('0 1! 2 3 4 5! 6 7')
  expect(m.recorrido[0]).toMatchObject({ golpe: 1, golpes: 4, faltan: 3 })
  expect(m.recorrido[2]).toMatchObject({ golpes: 4, faltan: 0 })
  // Con una corchea, el primer golpe es el del compás siguiente.
  expect(golpes(leerMusica(partitura([CIFRA('4', 4) + tempo(60) + nota('G', 4, 1), nota('C', 4, 8)])))).toBe('0.5! 1.5 2.5 3.5')
})

it('un compás partido por una repetición sigue la misma cuenta', () => {
  const m = leerMusica(partitura([CIFRA('4', 4) + tempo(60) + nota('C', 4, 8), nota('C', 4, 6) + '<barline><repeat direction="backward"/></barline>', nota('G', 4, 2), nota('C', 4, 8)]))
  expect(golpes(m)).toBe('0! 1 2 3 4! 5 6 7! 8 9 10 11! 12 13 14 15! 16 17 18')
})

it('los golpes siguen la velocidad escrita', () => {
  const m = leerMusica(partitura([CIFRA('2', 4) + tempo(60) + nota('C', 4, 4), tempo(120) + nota('C', 4, 4)]))
  expect(golpes(m)).toBe('0! 1 2! 2.5')
  expect(m.recorrido.map((p) => p.golpe)).toEqual([1, 0.5])
})

const coro = identificar(`<score-partwise><part-list><score-part id="P1"><part-name>Soprano y contralto</part-name></score-part><score-part id="P2"><part-name>Piano</part-name></score-part></part-list>
<part id="P1">
  <measure>${DIV + tempo(60)}<note><rest/><duration>4</duration></note></measure>
  <measure>${nota('A', 4, 4) + nota('F', 4, 4, '<chord/>')}</measure>
  <measure>${nota('C', 5, 4, '<tie type="start"/>')}</measure>
  <measure>${nota('C', 5, 2, '<tie type="stop"/>') + nota('B', 4, 2)}</measure>
</part>
<part id="P2"><measure>${DIV + nota('F', 3, 4)}</measure><measure>${nota('F', 3, 4) + nota('C', 4, 4, '<chord/>')}</measure><measure>${nota('A', 3, 4)}</measure><measure>${nota('G', 3, 4)}</measure></part></score-partwise>`)
const nombrar = (e: ReturnType<typeof buscarEntrada>) => e && [e.nota.altura, e.nota.nombre, e.acorde.map((s) => s.nombre).join(' ')]

it('busca con qué nota entra una parte desde un compás', () => {
  const original = leerComoSuena(coro, { semitonos: 0 })
  expect(nombrar(buscarEntrada(original, { id: 'P1' }, 'c1'))).toEqual([69, 'La', 'Fa Do Fa La'])
  expect(nombrar(buscarEntrada(original, { id: 'P1', abajo: true }, 'c1'))).toEqual([65, 'Fa', 'Fa Do Fa La'])
  // La que viene ligada no es una entrada.
  expect(nombrar(buscarEntrada(original, { id: 'P1' }, 'c4'))).toEqual([71, 'Si', 'Sol Si'])
  expect(nombrar(buscarEntrada(original, { id: 'P2' }, 'c3'))).toEqual([57, 'La', 'La Do'])
})

it('da la nota en el tono elegido, con la parte movida y sin lo oculto', () => {
  const entrada = (lectura: Parameters<typeof leerComoSuena>[1], compas = 'c1') => nombrar(buscarEntrada(leerComoSuena(coro, lectura), { id: 'P1' }, compas))
  expect(entrada({ semitonos: -1 })?.slice(0, 2)).toEqual([68, 'Sol♯'])
  expect(entrada({ semitonos: 2, partes: { P1: { semitonos: 12, oculta: false } } })?.slice(0, 2)).toEqual([83, 'Si'])
  expect(entrada({ semitonos: 0, partes: { P1: { semitonos: 0, oculta: true } } })?.[0]).toBe(69)
  expect(entrada({ semitonos: 0, ocultos: [[1, 2]] }, 'c3')?.[1]).toBe('Do')
})

it('avisa si la parte ya no entra', () => {
  const m = leerMusica(partitura([DIV + nota('C', 4, 4), '<note><rest/><duration>4</duration></note>']))
  expect(buscarEntrada(m, { id: 'P1' }, 'c2')).toBe(undefined)
})
