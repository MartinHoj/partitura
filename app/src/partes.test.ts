import { describe, expect, it } from 'vitest'
import { compasALaVista, correrArmadura, leerPartes, leerTonalidad, nombrarTonalidad, ocultar, pentagramasVisibles, proponerVoz, tieneDosVoces, vocesDe, verComo } from './partes'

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
    expect(leerPartes(obra(''))).toEqual([{ id: 'P1', nombre: 'Voz & coro', pentagramas: 1, voces: [] }, { id: 'P2', nombre: 'Parte 2', pentagramas: 2, voces: [] }])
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

const conCompases = (...cs: string[]) => `<score-partwise><part-list><score-part id="P1"><part-name>Voz</part-name></score-part></part-list><part id="P1">${cs.map((c, i) => `<measure id="c${i + 1}" number="${i + 1}">${c}</measure>`).join('')}</part></score-partwise>`

it('oculta compases, avisa dónde, y no pierde los cambios de clave o armadura que había en ellos', () => {
  const xml = conCompases(
    '<attributes><divisions>4</divisions><key><fifths>0</fifths></key><clef number="1"><sign>G</sign></clef><clef number="2"><sign>F</sign></clef></attributes>a',
    '<attributes><key><fifths>2</fifths></key></attributes>b',
    '<attributes><divisions>8</divisions><clef number="2"><sign>C</sign></clef></attributes>c',
    '<print new-system="yes"/><attributes><time><beats>3</beats></time></attributes>d',
    'e',
  )
  const visto = verComo(xml, 0, {}, [[2, 3]])
  expect(visto).toContain('</attributes>a</measure><measure id="c4" number="4"><attributes><divisions>8</divisions><key><fifths>2</fifths></key><time><beats>3</beats></time><clef number="2"><sign>C</sign></clef></attributes><direction placement="above"><direction-type><words enclosure="rectangle">sin 2–3</words></direction-type></direction>d</measure><measure id="c5" number="5">e</measure>')
  expect(visto).not.toMatch(/id="c[23]"/)
  expect(verComo(xml, 2, {}, [[2, 3]])).toContain('<fifths>4</fifths>')
  const sinElPrimero = verComo(xml, 0, {}, [[1, 1]])
  expect(sinElPrimero).toContain('<part id="P1"><measure id="c2" number="2"><attributes><divisions>4</divisions><key><fifths>2</fifths></key><clef number="1">')
  expect(sinElPrimero).toContain('sin el 1<')
})

it('junta tramos ocultos que se tocan y encuentra el compás a la vista', () => {
  expect(ocultar([[5, 8]], 4, 2)).toEqual([[2, 8]])
  expect(ocultar([[2, 3], [10, 12]], 5, 5)).toEqual([[2, 3], [5, 5], [10, 12]])
  expect(ocultar([[2, 3], [10, 12]], 1, 20)).toEqual([[1, 20]])
  expect([compasALaVista('c7', [[5, 8]]), compasALaVista('c2', [[1, 3]]), compasALaVista('c4', [[5, 8]])]).toEqual(['c4', 'c4', 'c4'])
})

it('propone la parte que canta', () => {
  const obra = (...partes: [string, string][]) => `<part-list>${partes.map(([n], i) => `<score-part id="P${i}"><part-name>${n}</part-name></score-part>`).join('')}</part-list>${partes.map(([, m], i) => `<part id="P${i}">${m}</part>`).join('')}`
  const LETRA = '<note><lyric><text>la</text></lyric></note>'
  const proponer = (xml: string, antes?: string) => proponerVoz(xml, vocesDe(leerPartes(xml)), antes)?.nombre
  expect(proponer(obra(['Piano', ''], ['Solo', LETRA]))).toBe('Solo')
  expect(proponer(obra(['Flauta', LETRA], ['Tenor', LETRA]))).toBe('Tenor')
  expect(proponer(obra(['Piano', ''], ['Contralto', '']))).toBe('Contralto')
  expect(proponer(obra(['Soprano', LETRA], ['Bajo', LETRA]), 'Bajo')).toBe('Bajo')
  expect(proponer(obra(['Soprano', LETRA], ['Alto', LETRA]), 'Bajo')).toBe('Soprano')
  expect(proponer(obra(['Órgano', ''], ['Flauta', '']))).toBe('Órgano')
})

it('sabe si una parte tiene dos voces', () => {
  const xml = '<part id="P1"><note><voice>1</voice></note><note><voice>1</voice></note></part><part id="P2"><note><voice>1</voice></note><note><voice>2</voice></note></part><part id="P3"><note><chord/></note></part>'
  expect(['P1', 'P2', 'P3', 'P4'].map((id) => tieneDosVoces(xml, id))).toEqual([false, true, true, false])
})
