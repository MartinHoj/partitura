// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { explicar, nombrarCambio } from './ComoTeQueda'
import type { Lectura, MiParte } from './datos'
import { leerComoSuena } from './musica'
import { correrArmadura, leerTonalidad, nombrarTonalidad } from './partes'
import { notasDe, sugerir, VOCES } from './registro'

const PASOS: Record<string, number> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 }
/** Una melodía como `F4 G4:2 | B-4`: nota, octava y negras que dura. */
const parte = (id: string, melodia: string, quintas: number) => `<part id="${id}">${melodia.split('|').map((compas, i) => `<measure number="${i + 1}" id="c${i + 1}">${i ? '' : `<attributes><divisions>4</divisions><key><fifths>${quintas}</fifths><mode>major</mode></key></attributes>`}${compas.trim().split(/\s+/).map((n, k) => {
  const [, paso, signo, octava, dura = '1'] = /^([A-G])([-+]?)(\d)(?::([\d.]+))?$/.exec(n)!
  return `<note id="${id}-${i + 1}-${k}-${PASOS[paso!]}"><pitch><step>${paso}</step>${signo ? `<alter>${signo === '-' ? -1 : 1}</alter>` : ''}<octave>${octava}</octave></pitch><duration>${Number(dura) * 4}</duration></note>`
}).join('')}</measure>`).join('')}</part>`
const partitura = (quintas: number, ...melodias: string[]) =>
  `<score-partwise><part-list>${melodias.map((_, i) => `<score-part id="P${i + 1}"><part-name>Voz ${i + 1}</part-name></score-part>`).join('')}</part-list>${melodias.map((m, i) => parte(`P${i + 1}`, m, quintas)).join('')}</score-partwise>`
const registro = (voz: string) => VOCES.find((v) => v.nombre === voz)!.registro

function para(voz: string, xml: string, lectura: Partial<Lectura> = {}, mia: MiParte = {}) {
  const { semitonos = 0 } = lectura
  const { quintas, ...t } = leerTonalidad(xml)
  const notas = notasDe(leerComoSuena(xml, { semitonos, ...lectura }), { id: 'P1', ...mia })
  const s = sugerir(notas, registro(voz), semitonos, (m) => Math.abs(quintas + correrArmadura(quintas, semitonos + m)))!
  return { ...s, dice: explicar(s), tono: nombrarTonalidad({ quintas, ...t }, semitonos + s.mover) }
}

const NOCHE_DE_PAZ = partitura(0, `G4:1.5 A4:0.5 G4 | E4:3 | G4:1.5 A4:0.5 G4 | E4:3 | D5:2 D5 | B4:3 | C5:2 C5 | G4:3 | A4:2 A4 | C5:1.5 B4:0.5 A4 | G4:1.5 A4:0.5 G4 | E4:3
  | A4:2 A4 | C5:1.5 B4:0.5 A4 | G4:1.5 A4:0.5 G4 | E4:3 | D5:2 D5 | F5:1.5 D5:0.5 B4 | C5:3 | E5:3 | C5:1.5 G4:0.5 E4 | G4:1.5 F4:0.5 D4 | C4:3`)
const ODA = partitura(2, 'F+4 F+4 G4 A4 | A4 G4 F+4 E4 | D4 D4 E4 F+4 | F+4:1.5 E4:0.5 E4:2 | E4 E4 F+4 D4 | E4 F+4:0.5 G4:0.5 F+4 D4 | E4 D4 A3:2')
const AVE_MARIA = partitura(-2, 'B-4:3 A4:0.5 B-4:0.5 | D5:3 C5 | B-4:4 | C5:2 B-4 A4 | G4 A4 B-4:2 | F5:2 D5 E-5 | F5:3 D5 | C5:2 F4:2 | B-4:4')

it('coincide con lo que elegiría una persona en tres obras conocidas', () => {
  // Las contraltos suelen cantarla en La: en Do, el Fa agudo queda lejos.
  expect(para('Contralto', NOCHE_DE_PAZ)).toMatchObject({ mover: -3, tono: 'La mayor', quedan: 0, dice: 'Tu parte va de Do a Fa. 2 notas quedan por encima de tu registro.' })
  expect(para('Soprano', NOCHE_DE_PAZ)).toMatchObject({ mover: 0, dice: 'Tu parte va de Do a Fa. Entra en tu registro.' })
  // A un tenor el La grave le queda bajo: en Fa la canta cómodo.
  expect(para('Tenor', ODA, {}, { octavaAbajo: true })).toMatchObject({ mover: 3, porAbajo: 1, quedan: 0, tono: 'Fa mayor' })
  expect(para('Contralto', ODA)).toMatchObject({ mover: 0, dice: 'Tu parte va de La a La. Entra en tu registro.' })
  // Las ediciones para voz grave están en Sol.
  expect(para('Bajo', AVE_MARIA, {}, { octavaAbajo: true })).toMatchObject({ mover: -3, tono: 'Sol mayor', quedan: 0 })
})

it('en el tono sugerido ya no hay nada para sugerir', () => {
  expect(para('Contralto', NOCHE_DE_PAZ, { semitonos: -3 })).toMatchObject({ mover: 0, porEncima: 0, dice: 'Tu parte va de La a Re. Entra en tu registro.' })
  expect(para('Contralto', NOCHE_DE_PAZ, { semitonos: 2 })).toMatchObject({ mover: -5, tono: 'La mayor' })
})

it('tiene en cuenta la parte movida aparte, y no cuenta los compases ocultos', () => {
  const partes = { P1: { semitonos: -12, oculta: false } }
  expect(para('Tenor', NOCHE_DE_PAZ, { partes })).toMatchObject({ mover: 0, porAbajo: 0, porEncima: 0 })
  expect(para('Tenor', NOCHE_DE_PAZ).mover).toBe(-8)
  // Sin el compás 18, que tiene el Fa, y el 20, que tiene el Mi, entra.
  expect(para('Contralto', NOCHE_DE_PAZ, { ocultos: [[18, 18], [20, 20]] })).toMatchObject({ mover: 0, dice: 'Tu parte va de Do a Re. Entra en tu registro.' })
})

it('dice cuando no entra en ningún tono, y cuántas quedarían', () => {
  const ancha = partitura(0, 'C4 C4 G3 C5 | G4 E3:0.5 F3:0.5 G5 F5 | C4:4')
  const s = para('Contralto', ancha)
  expect(s.quedan).toBeGreaterThan(0)
  expect(s.dice).toMatch(/^Tu parte va de Mi a Sol\. 2 notas quedan por encima de tu registro y 1 por debajo\. (En otro tono quedaría|No hay otro tono)/)
})

it('nombra el cambio como se dice', () => {
  expect([-1, 3, -12, 12, 14].map(nombrarCambio)).toEqual(['1 semitono más abajo', '3 semitonos más arriba', 'una octava más abajo', 'una octava más arriba', '14 semitonos más arriba'])
})
