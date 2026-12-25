// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  acordesDe, agregarDespues, alterar, alternarSilencio, buscar, cambiarFigura, compasesDudosos, dividir, escribirAcorde, escribirSilaba, leerAcorde,
  leerNota, moverPorPasos, quitar, reescribirAcorde, vecina,
} from './corregir'
import { identificar } from './importar'

const n = (altura: string, dura = 2, extra = '', voz = 1) => {
  const [, paso, signo, octava] = /^([A-G])([#b]?)(\d)$/.exec(altura) ?? []
  const alter = { '#': 1, b: -1 }[signo ?? '']
  const que = paso ? `<pitch><step>${paso}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${octava}</octave></pitch>` : '<rest/>'
  const tipo = { 8: 'whole', 4: 'half', 2: 'quarter', 1: 'eighth' }[dura]
  return `<note>${extra.includes('chord') ? '<chord/>' : ''}${que}<duration>${dura}</duration><voice>${voz}</voice><type>${tipo}</type><staff>${voz}</staff>${extra.replace('<chord/>', '')}</note>`
}
const atras = (d: number) => `<backup><duration>${d}</duration></backup>`
const inicio = (quintas = 0, cifra = '4/4') => {
  const [a, b] = cifra.split('/')
  return `<attributes><divisions>2</divisions><key><fifths>${quintas}</fifths></key><time><beats>${a}</beats><beat-type>${b}</beat-type></time></attributes>`
}
/** Cada parte es una lista de compases. Las notas quedan numeradas n1, n2… en orden. */
const armar = (...partes: string[][]) => new DOMParser().parseFromString(identificar(
  `<score-partwise>${partes.map((p, i) => `<part id="P${i + 1}">${p.map((c, k) => `<measure number="${k + 1}">${c}</measure>`).join('')}</part>`).join('')}</score-partwise>`,
), 'application/xml')

const altura = (d: Document, id: string) => { const x = leerNota(d, id); return `${x.paso}${{ '1': '#', '-1': 'b' }[x.alteracion] ?? ''}${x.octava}` }
const signo = (d: Document, id: string) => buscar(d, id).querySelector('accidental')?.textContent
const etiquetas = (d: Document, id: string) => [...buscar(d, id).children].map((e) => e.tagName)

describe('altura', () => {
  it('se mueve por la escala de la tonalidad y cambia de octava', () => {
    const d = armar([inicio(1) + n('E4') + n('B4') + n('C4') + n('G4')])
    moverPorPasos(d, 'n1', 1)
    moverPorPasos(d, 'n2', 1)
    moverPorPasos(d, 'n3', -1)
    expect(['n1', 'n2', 'n3'].map((i) => altura(d, i))).toEqual(['F#4', 'C5', 'B3'])
    expect(signo(d, 'n1')).toBeUndefined()
  })

  it('dibuja la alteración y el becuadro que hace falta después', () => {
    const d = armar([inicio() + n('F4') + n('F4') + n('F5') + n('F4')])
    alterar(d, 'n1', 1)
    expect([signo(d, 'n1'), signo(d, 'n2'), signo(d, 'n3'), signo(d, 'n4')]).toEqual(['sharp', 'natural', undefined, undefined])
    expect(etiquetas(d, 'n1')).toEqual(['pitch', 'duration', 'voice', 'type', 'accidental', 'staff'])
    alterar(d, 'n1', 0)
    expect([signo(d, 'n1'), signo(d, 'n2')]).toEqual([undefined, undefined])
  })
})

describe('duración', () => {
  it('no corre a las otras voces', () => {
    const d = armar([inicio() + n('C4', 4) + n('D4', 4) + atras(8) + n('C3', 8, '', 2)])
    cambiarFigura(d, 'n1', 'half', true)
    expect(d.querySelector('backup duration')!.textContent).toBe('10')
    expect(leerNota(d, 'n1')).toMatchObject({ figura: 'half', puntillo: true })
    expect(compasesDudosos(d)).toEqual(['c1'])
    cambiarFigura(d, 'n2', 'quarter', false)
    expect(d.querySelector('backup duration')!.textContent).toBe('8')
    expect(compasesDudosos(d)).toEqual([])
  })

  it('hace más finas las divisiones si una figura no entra', () => {
    const d = armar([inicio() + n('C4') + n('D4') + n('E4', 4)], [inicio() + n('C3', 8)])
    cambiarFigura(d, 'n1', '16th', false)
    expect(d.querySelector('part#P1 divisions, part[id="P1"] divisions')!.textContent).toBe('4')
    expect([...d.querySelectorAll('part[id="P1"] note > duration')].map((e) => e.textContent)).toEqual(['1', '4', '8'])
    expect(d.querySelector('part[id="P2"] note > duration')!.textContent).toBe('8')
  })

  it('cambia juntas las notas simultáneas y une las corcheas de cada tiempo', () => {
    const d = armar([inicio() + n('C4') + n('E4', 2, '<chord/>') + n('D4', 1) + n('D4', 1) + n('E4', 1) + n('F4', 1)])
    cambiarFigura(d, 'n2', 'eighth', false)
    expect([leerNota(d, 'n1').figura, leerNota(d, 'n2').figura]).toEqual(['eighth', 'eighth'])
    expect(['n1', 'n2', 'n3', 'n4', 'n5', 'n6'].map((i) => buscar(d, i).querySelector('beam')?.textContent)).toEqual(['begin', undefined, 'end', 'begin', 'end', undefined])
  })
})

describe('notas y silencios', () => {
  it('una nota pasa a silencio y vuelve', () => {
    const d = armar([inicio() + n('C4') + n('A4', 2, '<lyric number="1"><syllabic>single</syllabic><text>sol</text></lyric>') + n('E4', 4)])
    alternarSilencio(d, 'n2')
    expect(leerNota(d, 'n2')).toMatchObject({ silencio: true, figura: 'quarter', estrofas: [{ numero: '1', texto: '' }] })
    alternarSilencio(d, 'n2')
    expect(altura(d, 'n2')).toBe('C4')
  })

  it('agrega y saca notas sin mover a la otra voz', () => {
    const d = armar([inicio() + n('C4') + n('D4') + n('E4') + atras(6) + n('C3', 8, '', 2)])
    expect(compasesDudosos(d)).toEqual(['c1'])
    const nueva = agregarDespues(d, 'n3')
    expect(nueva).toBe('n5')
    expect(d.querySelector('backup duration')!.textContent).toBe('8')
    expect(compasesDudosos(d)).toEqual([])
    expect(vecina(d, 'n3', 1)).toBe(nueva)
    expect(vecina(d, nueva, 1)).toBeUndefined()
    expect(quitar(d, nueva)).toBe('n3')
    expect(d.querySelector('backup duration')!.textContent).toBe('6')
  })

  it('al sacar la primera de un grupo, la siguiente queda en su lugar con la letra', () => {
    const d = armar([inicio() + n('C4', 8, '<lyric number="1"><text>la</text></lyric>') + n('E4', 8, '<chord/>')])
    quitar(d, 'n1')
    expect(leerNota(d, 'n2')).toMatchObject({ paso: 'E', estrofas: [{ numero: '1', texto: 'la' }] })
    expect(compasesDudosos(d)).toEqual([])
  })
})

describe('letra', () => {
  const lugares = (d: Document) => [...d.querySelectorAll('lyric')].map((l) => `${l.querySelector('text')!.textContent}:${l.querySelector('syllabic')!.textContent}`)
  it('un guion al final une la sílaba con la siguiente', () => {
    const d = armar([inicio() + n('C4') + n('D4') + n('E4') + n('F4')])
    escribirSilaba(d, 'n1', '1', 'a-')
    escribirSilaba(d, 'n2', '1', 'le-')
    escribirSilaba(d, 'n4', '1', 'grí')
    expect(lugares(d)).toEqual(['a:begin', 'le:middle', 'grí:end'])
    expect(leerNota(d, 'n2').estrofas).toEqual([{ numero: '1', texto: 'le-' }])
    escribirSilaba(d, 'n2', '1', 'le')
    expect(lugares(d)).toEqual(['a:begin', 'le:end', 'grí:single'])
    escribirSilaba(d, 'n2', '1', '')
    expect(lugares(d)).toEqual(['a:begin', 'grí:end'])
  })
})

describe('acordes', () => {
  it.each([['F#m7/C#', 'F#m7/C#'], ['Sol7', 'G7'], ['Sib', 'Bb'], ['Dom', 'Cm'], ['Fadd9', 'Fadd9'], ['La m / Mi', 'Am/E'], ['g', 'G']])('entiende %s', (escrito, leido) => {
    const d = armar([inicio() + n('C4', 8)])
    escribirAcorde(d, 'n1', escrito)
    expect(leerNota(d, 'n1').acorde).toBe(leido)
    expect(d.querySelectorAll('harmony')).toHaveLength(1)
  })

  it('cambia, saca y rechaza', () => {
    const d = armar([inicio() + n('C4', 4) + n('D4', 4)])
    escribirAcorde(d, 'n2', 'C')
    escribirAcorde(d, 'n2', 'Dm')
    expect([leerNota(d, 'n1').acorde, leerNota(d, 'n2').acorde]).toEqual(['', 'Dm'])
    expect(() => escribirAcorde(d, 'n2', 'hola')).toThrow(/no es un acorde/)
    expect(leerNota(d, 'n2').acorde).toBe('Dm')
    escribirAcorde(d, 'n2', ' ')
    expect(d.querySelector('harmony')).toBeNull()
  })

  it('conserva el lugar de un acorde que cae en medio de una nota', () => {
    const d = armar([inicio() + '<harmony><root><root-step>G</root-step></root><kind text="7">dominant</kind><offset>4</offset></harmony>' + n('C4', 8)])
    expect(leerNota(d, 'n1').acorde).toBe('')
    reescribirAcorde(acordesDe(d, 'c1')[0]!, 'Am')
    expect(leerAcorde(acordesDe(d, 'c1')[0]!)).toBe('Am')
    expect(d.querySelector('harmony offset')!.textContent).toBe('4')
  })
})

describe('compasesDudosos', () => {
  const lleno = n('C4', 8)
  it('acepta una anacrusa y un final más corto', () => {
    expect(compasesDudosos(armar([inicio() + n('C4'), lleno, n('C4', 4)], [inicio() + n('C4'), lleno, n('C4', 4)]))).toEqual([])
  })
  it('marca el que sobra, el que falta y el que no coincide entre partes', () => {
    expect(compasesDudosos(armar([inicio() + lleno, lleno + n('C4'), lleno, n('C4', 4), lleno], [inicio() + lleno, lleno, n('C4', 4), n('C4', 4), lleno]))).toEqual(['c2', 'c3', 'c4'])
  })
  it('respeta el cambio de cifra', () => {
    expect(compasesDudosos(armar([inicio() + lleno, inicio(0, '6/8') + n('C4', 4) + n('C4', 2), n('C4', 4) + n('C4', 2), lleno, lleno]))).toEqual(['c4', 'c5'])
  })
})

describe('dividir', () => {
  const vista = (y: number) => n('C4', 8).replace('</note>', `<!-- imgpos: 100, ${y} --></note>`)
  const renglon = '<print new-system="yes"/>'
  it('sigue los renglones del original y sabe en qué página está cada uno', () => {
    const d = armar([inicio() + vista(600), vista(700), renglon + vista(1500), renglon + vista(300)])
    expect(dividir(d)).toEqual([
      { desde: 1, hasta: 2, original: { orden: 0, arriba: 144, abajo: 168 } },
      { desde: 3, hasta: 3, original: { orden: 0, arriba: 360, abajo: 360 } },
      { desde: 4, hasta: 4, original: { orden: 1, arriba: 72, abajo: 72 } },
    ])
  })
  it('sin renglones marcados, va de a cuatro compases', () => {
    expect(dividir(armar([Array.from({ length: 6 }, () => n('C4', 8))].flat())).map((t) => [t.desde, t.hasta])).toEqual([[1, 4], [5, 6]])
  })
})
