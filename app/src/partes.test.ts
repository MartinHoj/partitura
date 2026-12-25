import { describe, expect, it } from 'vitest'
import { correrArmadura, leerPartes, leerTonalidad, nombrarTonalidad, pentagramasVisibles, verComo } from './partes'

const altura = (paso: string, octava: number, alteracion = 0) =>
  `<pitch><step>${paso}</step>${alteracion ? `<alter>${alteracion}</alter>` : ''}<octave>${octava}</octave></pitch>`
const nota = (...a: Parameters<typeof altura>) => `<note>${altura(...a)}</note>`
const acorde = (raiz: string, bajo?: string) =>
  `<harmony><root><root-step>${raiz}</root-step></root><kind>major</kind>${bajo ? `<bass><bass-step>${bajo}</bass-step></bass>` : ''}</harmony>`
const obra = (voz: string, piano = nota('C', 3), quintas = 0) => `<score-partwise><part-list>
  <score-part id="P1"><part-name>Voz &amp; coro</part-name></score-part><score-part id="P2"><part-name></part-name></score-part></part-list>
  <part id="P1"><measure number="1"><attributes><key><fifths>${quintas}</fifths></key></attributes>${voz}</measure></part>
  <part id="P2"><measure number="1"><attributes><key><fifths>${quintas}</fifths></key><staves>2</staves></attributes>${piano}</measure></part></score-partwise>`

const alturas = (xml: string) => [...xml.matchAll(/<step>(\w)<\/step>(?:<alter>(-?\d)<\/alter>)?<octave>(-?\d+)/g)].map(([, p, a, o]) => `${p}${{ '1': '#', '2': 'x', '-1': 'b', '-2': 'bb' }[a ?? ''] ?? ''}${o}`)
const armaduras = (xml: string) => [...xml.matchAll(/<fifths>(-?\d+)/g)].map(([, n]) => Number(n))

describe('verComo', () => {
  it('sin cambios devuelve lo mismo', () => {
    expect(verComo(obra(nota('E', 4)), 0)).toBe(obra(nota('E', 4)))
  })

  it('mueve toda la obra, con armadura y acordes', () => {
    const r = verComo(obra(acorde('C', 'G') + nota('E', 4) + nota('B', 4)), 2)
    expect(alturas(r)).toEqual(['F#4', 'C#5', 'D3'])
    expect(armaduras(r)).toEqual([2, 2])
    expect(r).toContain('<root-step>D</root-step>')
    expect(r).toContain('<bass-step>A</bass-step>')
  })

  it('mueve una sola parte y deja quietos a la otra y a los acordes', () => {
    const r = verComo(obra(acorde('C') + nota('E', 4)), 0, { P1: { semitonos: -12, oculta: false } })
    expect(alturas(r)).toEqual(['E3', 'C3'])
    expect(armaduras(r)).toEqual([0, 0])
    expect(r).toContain('<root-step>C</root-step>')
  })

  it('suma el movimiento de la parte al de la obra', () => {
    const r = verComo(obra(acorde('C') + nota('C', 4)), 2, { P1: { semitonos: 3, oculta: false } })
    expect(alturas(r)).toEqual(['F4', 'D3'])
    expect(armaduras(r)).toEqual([-1, 2])
    expect(r).toContain('<root-step>D</root-step>')
  })

  it('cambia el dibujo de una alteración cuando hace falta', () => {
    const r = verComo(obra(`<note>${altura('F', 4, 1)}<accidental>sharp</accidental></note><note>${altura('F', 4)}<accidental>natural</accidental></note>`), 1)
    expect(alturas(r).slice(0, 2)).toEqual(['G4', 'Gb4'])
    expect([...r.matchAll(/<accidental>(\w+)/g)].map((m) => m[1])).toEqual(['natural', 'flat'])
  })

  it('al volver al tono original queda todo como estaba', () => {
    for (const quintas of [-5, 0, 4]) {
      const original = obra(nota('F', 4, 1) + nota('B', 3, -1) + nota('C', 4), undefined, quintas)
      for (let s = -12; s <= 12; s++) {
        const vuelta = verComo(verComo(original, s), -s)
        const suenan = (xml: string) => [...xml.matchAll(/<step>(\w)<\/step>(?:<alter>(-?\d)<\/alter>)?<octave>(-?\d+)/g)].map(([, p, a, o]) => 12 * Number(o) + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[p!]! + Number(a ?? 0))
        expect(suenan(vuelta)).toEqual(suenan(original))
      }
    }
  })

  it('oculta una parte, pero nunca todas', () => {
    const r = verComo(obra(nota('E', 4)), 0, { P2: { semitonos: 0, oculta: true } })
    expect(r).not.toContain('P2')
    expect(alturas(r)).toEqual(['E4'])
    const todas = { P1: { semitonos: 0, oculta: true }, P2: { semitonos: 0, oculta: true } }
    expect(verComo(obra(nota('E', 4)), 0, todas)).toBe(obra(nota('E', 4)))
  })
})

describe('partes', () => {
  it('lee nombres y pentagramas', () => {
    expect(leerPartes(obra(''))).toEqual([{ id: 'P1', nombre: 'Voz & coro', pentagramas: 1 }, { id: 'P2', nombre: 'Parte 2', pentagramas: 2 }])
  })

  it('los pentagramas conservan su número al ocultar una parte', () => {
    expect(pentagramasVisibles(leerPartes(obra('')))).toEqual([0, 1, 2])
    expect(pentagramasVisibles(leerPartes(obra('')), { P1: { semitonos: 0, oculta: true } })).toEqual([1, 2])
  })
})

describe('tonalidad', () => {
  it('elige la armadura con menos alteraciones', () => {
    expect([-5, 5, 6, -6, 0].map((q, i) => q + correrArmadura(q, [1, 1, 1, -1, 6][i]!))).toEqual([2, 0, 1, -1, -6])
    expect(correrArmadura(7, 12)).toBe(0)
  })

  it('la nombra, y reconoce una menor por cómo termina', () => {
    expect(nombrarTonalidad(leerTonalidad(obra(nota('C', 4))))).toBe('Do mayor')
    const menor = leerTonalidad(obra(acorde('E') + nota('C', 4), undefined, 1))
    expect(nombrarTonalidad(menor)).toBe('Mi menor')
    expect(nombrarTonalidad(menor, 1)).toBe('Fa menor')
    expect(nombrarTonalidad({ quintas: 0, menor: false }, -2)).toBe('Si♭ mayor')
    for (let q = -7; q <= 7; q++) for (let s = -12; s <= 12; s++) for (const m of [true, false]) expect(nombrarTonalidad({ quintas: q, menor: m }, s)).not.toContain('undefined')
  })
})
