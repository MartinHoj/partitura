import { describe, expect, it } from 'vitest'
import { decirVoz, leerPartes, llamarParte, verComo, vocesDe } from './partes'
import { juntarNombres, reconocer } from './voces'

const PASOS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const nota = (midi: number, { dura = 1, junto = false, voz = 1, pentagrama = 0, letra = false } = {}) => {
  const paso = PASOS[midi % 12]!
  return `<note>${junto ? '<chord/>' : ''}<pitch><step>${paso[0]}</step>${paso[1] ? '<alter>1</alter>' : ''}<octave>${Math.floor(midi / 12) - 1}</octave></pitch><duration>${dura}</duration><voice>${voz}</voice>${pentagrama ? `<staff>${pentagrama}</staff>` : ''}${letra ? '<lyric><text>la</text></lyric>' : ''}</note>`
}
const CLAVES = { sol: '<sign>G</sign><line>2</line>', sol8: '<sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change>', fa: '<sign>F</sign><line>4</line>', do: '<sign>C</sign><line>4</line>' }
type Clave = keyof typeof CLAVES
const inicio = (...claves: Clave[]) => `<attributes><divisions>1</divisions>${claves.length > 1 ? `<staves>${claves.length}</staves>` : ''}${claves.map((c, i) => `<clef number="${i + 1}">${CLAVES[c]}</clef>`).join('')}</attributes>`
const escala = [0, 2, 4, 2]

/** Una voz por pentagrama, alrededor de una altura. */
const sola = (clave: Clave, centro: number, letra = false) => inicio(clave) + escala.map((s) => nota(centro + s, { letra })).join('')
/** Dos voces en un pentagrama, con una plica para las dos. */
const juntas = (clave: Clave, a: number, b: number) => inicio(clave) + escala.map((s) => nota(a + s) + nota(b + s, { junto: true })).join('')
const PIANO = inicio('sol', 'fa') + [60, 64, 67].map((n, i) => nota(n, { junto: i > 0, pentagrama: 1 })).join('') + '<backup><duration>1</duration></backup>' + nota(48, { voz: 5, pentagrama: 2 })

const obra = (...partes: [string, string][]) => `<score-partwise><part-list>${partes.map(([n], i) => `<score-part id="P${i + 1}"><part-name>${n}</part-name></score-part>`).join('')}</part-list>${partes.map(([, m], i) => `<part id="P${i + 1}"><measure number="1">${m}</measure></part>`).join('')}</score-partwise>`
const nombres = (...partes: [string, string][]) => vocesDe(leerPartes(obra(...partes))).map((v) => v.nombre)
/** Como las deja una conversión: todas se llaman igual. */
const coro = (...voces: [Clave, number][]) => nombres(...voces.map(([c, n]): [string, string] => ['Voice', sola(c, n)]))

describe('nombres que trae la partitura', () => {
  it('los entiende en varios idiomas y con el número de cualquier lado', () => {
    const dicho = (n: string) => reconocer(n)?.map((v) => `${v.cuerda}${v.numero ?? ''}`).join('+')
    expect(['Tenor I', 'T2', 'T. 2', '1st Soprano', 'Soprano 1°', 'Sopranos', 'ALTO', 'Bass', 'Bassi II', 'Barítono', 'Mezzo-soprano', 'Mezzo Soprano 2'].map(dicho))
      .toEqual(['Tenor1', 'Tenor2', 'Tenor2', 'Soprano1', 'Soprano1', 'Soprano', 'Contralto', 'Bajo', 'Bajo2', 'Barítono', 'Mezzosoprano', 'Mezzosoprano2'])
    expect(['S.A.', 'SA', 'Tenor 1 y 2', 'Soprano / Alto', 'Tenor & Bass', 'Soprano 1, 2 y contralto', 'SATB'].map(dicho))
      .toEqual(['Soprano+Contralto', 'Soprano+Contralto', 'Tenor1+Tenor2', 'Soprano+Contralto', 'Tenor+Bajo', 'Soprano1+Soprano2+Contralto', 'Soprano+Contralto+Tenor+Bajo'])
  })

  it('no confunde un instrumento con una voz', () => {
    expect(['Piano', 'Tenor Sax', 'Bass Guitar', 'Clarinete en Si b', 'Contrabajo', 'Alto Flute', 'Violin I', '', '2', 'Voz', 'Solista'].map(reconocer)).toEqual(Array(11).fill(undefined))
  })

  it('juntar los nombres de un pentagrama se puede volver a leer', () => {
    for (const n of [['Soprano', 'Contralto'], ['Tenor 1', 'Tenor 2'], ['Soprano', 'Contralto', 'Tenor', 'Bajo'], ['Soprano 1', 'Soprano 2', 'Contralto']]) {
      expect(reconocer(juntarNombres(n))!.map((v) => v.cuerda + (v.numero ? ` ${v.numero}` : ''))).toEqual(n)
    }
    expect(juntarNombres(['Tenor 1', 'Tenor 2'])).toBe('Tenor 1 y 2')
    expect(juntarNombres(['Soprano', 'Contralto', 'Tenor', 'Bajo'])).toBe('Soprano, contralto, tenor y bajo')
  })
})

describe('voces sin nombre', () => {
  it('reconoce las formaciones habituales', () => {
    expect(coro(['sol', 71], ['sol', 64], ['sol8', 59], ['fa', 49])).toEqual(['Soprano', 'Contralto', 'Tenor', 'Bajo'])
    expect(coro(['sol', 71], ['sol', 64], ['fa', 58], ['fa', 48])).toEqual(['Soprano', 'Contralto', 'Tenor', 'Bajo'])
    expect(coro(['sol', 71], ['sol', 64], ['do', 58], ['fa', 48])).toEqual(['Soprano', 'Contralto', 'Tenor', 'Bajo'])
    expect(coro(['sol', 71], ['sol', 64], ['fa', 52])).toEqual(['Soprano', 'Contralto', 'Bajo'])
    expect(coro(['sol', 74], ['sol', 70], ['sol', 63])).toEqual(['Soprano 1', 'Soprano 2', 'Contralto'])
    expect(coro(['sol', 72], ['sol', 65], ['sol', 62])).toEqual(['Soprano', 'Contralto 1', 'Contralto 2'])
    expect(coro(['sol8', 63], ['sol8', 59], ['fa', 53], ['fa', 47])).toEqual(['Tenor 1', 'Tenor 2', 'Bajo 1', 'Bajo 2'])
    expect(coro(['sol8', 60], ['fa', 54], ['fa', 46])).toEqual(['Tenor', 'Barítono', 'Bajo'])
    expect(coro(['sol', 74], ['sol', 70], ['sol', 66], ['sol', 62], ['sol8', 62], ['sol8', 58], ['fa', 52], ['fa', 45]))
      .toEqual(['Soprano 1', 'Soprano 2', 'Contralto 1', 'Contralto 2', 'Tenor 1', 'Tenor 2', 'Bajo 1', 'Bajo 2'])
  })

  it('reconoce al tenor aunque la conversión no haya leído el 8 de la clave', () => {
    expect(coro(['sol', 71], ['sol', 64], ['sol', 71], ['fa', 49])).toEqual(['Soprano', 'Contralto', 'Tenor', 'Bajo'])
    expect(coro(['sol', 74], ['sol', 70], ['sol', 63], ['sol', 72], ['fa', 49])).toEqual(['Soprano 1', 'Soprano 2', 'Contralto', 'Tenor', 'Bajo'])
    expect(coro(['sol', 75], ['sol', 71], ['fa', 53], ['fa', 47])).toEqual(['Tenor 1', 'Tenor 2', 'Bajo 1', 'Bajo 2'])
  })

  it('separa dos voces que comparten el pentagrama', () => {
    expect(nombres(['Voice', juntas('sol', 71, 65)], ['Voice', juntas('fa', 59, 50)])).toEqual(['Soprano', 'Contralto', 'Tenor', 'Bajo'])
    const partes = leerPartes(obra(['Voice', juntas('sol', 71, 65)], ['Voice', juntas('fa', 59, 50)], ['Piano', PIANO]))
    expect(partes.map((p) => p.nombre)).toEqual(['Soprano y contralto', 'Tenor y bajo', 'Piano'])
    expect(partes[0]!.voces.map((v) => v.lugar)).toEqual(['arriba', 'abajo'])
  })

  it('separa también si una sostiene mientras la otra se mueve', () => {
    const musica = `${inicio('sol')}${[72, 74, 76, 74].map((n) => nota(n)).join('')}<backup><duration>4</duration></backup>${nota(64, { dura: 4, voz: 2 })}`
    expect(nombres(['Voice', musica], ['Voice', sola('fa', 50)])).toEqual(['Soprano', 'Contralto', 'Bajo'])
  })

  it('un coro en dos pentagramas no es un piano, si tiene letra', () => {
    const cerrado = (letra: boolean) => inicio('sol', 'fa') + escala.map((s) => nota(71 + s, { pentagrama: 1, letra }) + nota(65 + s, { pentagrama: 1, junto: true })).join('')
      + '<backup><duration>4</duration></backup>' + escala.map((s) => nota(59 + s, { voz: 5, pentagrama: 2 }) + nota(50 + s, { voz: 5, pentagrama: 2, junto: true })).join('')
    expect(nombres(['Piano', cerrado(true)])).toEqual(['Soprano', 'Contralto', 'Tenor', 'Bajo'])
    expect(nombres(['Piano', cerrado(false)])).toEqual(['Piano'])
    expect(nombres(['Acompañamiento', cerrado(true)])).toEqual(['Acompañamiento'])
    expect(nombres(['Coro', cerrado(false)], ['Piano', PIANO])).toEqual(['Soprano', 'Contralto', 'Tenor', 'Bajo', 'Piano'])
    expect(verComo(obra(['Piano', cerrado(true)]), 0)).toContain('<part-name>Coro</part-name>')
  })

  it('una sola línea con piano no es un coro: sigue siendo la voz', () => {
    expect(nombres(['Voice', sola('sol8', 60, true)], ['Piano', PIANO])).toEqual(['Voz', 'Piano'])
    expect(verComo(obra(['Voice', sola('sol', 70)], ['Piano', PIANO]), 0)).toContain('<part-name>Voz</part-name>')
  })

  it('sin nombre, son voces si hay letra', () => {
    expect(nombres(['', sola('sol', 71, true)], ['', sola('fa', 50)])).toEqual(['Soprano', 'Bajo'])
    expect(nombres(['', sola('sol', 71)], ['', sola('fa', 50)])).toEqual(['Parte 1', 'Parte 2'])
  })
})

describe('mezcla de nombres', () => {
  it('respeta los que dice la partitura y completa los demás', () => {
    expect(nombres(['Tenor 2', sola('sol8', 60)], ['Piano', PIANO])).toEqual(['Tenor 2', 'Piano'])
    expect(nombres(['Tenor II', sola('sol8', 60)], ['Tenor I', sola('sol8', 62)])).toEqual(['Tenor 2', 'Tenor 1'])
    expect(nombres(['Tenor', sola('sol8', 62)], ['Tenor', sola('sol8', 60)])).toEqual(['Tenor 1', 'Tenor 2'])
    expect(nombres(['Solista', sola('sol', 76)], ['Voice', sola('sol', 71)], ['Voice', sola('sol', 64)])).toEqual(['Solista', 'Soprano', 'Contralto'])
  })

  it('en el dibujo cambia los que no decían nada y deja los propios', () => {
    const visto = verComo(obra(['Voice', juntas('sol', 71, 65)], ['Voice', sola('sol8', 60)], ['Voice', sola('fa', 50)]), 0)
    expect(visto).toContain('<part-name>Soprano\nContralto</part-name><part-abbreviation>S.\nC.</part-abbreviation>')
    expect(visto).toContain('<part-name>Tenor</part-name><part-abbreviation>T.</part-abbreviation>')
    const propia = obra(['Tenor I', sola('sol8', 62)], ['Tenor II', sola('sol8', 60)])
    expect(verComo(propia, 0)).toBe(propia)
  })
})

describe('cambiar los nombres', () => {
  const ttbb = obra(['Voice', sola('sol8', 63)], ['Voice', sola('sol8', 59)], ['Voice', sola('fa', 53)], ['Voice', sola('fa', 47)], ['Piano', PIANO])
  const despues = (xml: string) => vocesDe(leerPartes(xml)).map((v) => v.nombre)

  it('al cambiar una voz se vuelven a numerar las iguales y las demás quedan', () => {
    const cambiada = decirVoz(ttbb, 2, 'Barítono')
    expect(despues(cambiada)).toEqual(['Tenor 1', 'Tenor 2', 'Barítono', 'Bajo', 'Piano'])
    expect(vocesDe(leerPartes(cambiada)).some((v) => v.deducida)).toBe(false)
    expect(despues(decirVoz(cambiada, 2, 'Tenor'))).toEqual(['Tenor 1', 'Tenor 2', 'Tenor 3', 'Bajo', 'Piano'])
  })

  it('un número que ya tiene otra voz se intercambia', () => {
    expect(despues(decirVoz(ttbb, 0, 'Tenor', 2))).toEqual(['Tenor 2', 'Tenor 1', 'Bajo 1', 'Bajo 2', 'Piano'])
  })

  it('una voz sola también puede tener número', () => {
    const sola2 = decirVoz(obra(['Voice', sola('sol8', 60)], ['Piano', PIANO]), 0, 'Tenor', 2)
    expect(despues(sola2)).toEqual(['Tenor 2', 'Piano'])
    expect(despues(decirVoz(sola2, 0, 'Tenor'))).toEqual(['Tenor', 'Piano'])
  })

  it('cambia una de las dos voces de un pentagrama', () => {
    const cerrada = obra(['Voice', juntas('sol', 71, 65)], ['Voice', juntas('fa', 59, 50)])
    expect(leerPartes(decirVoz(cerrada, 1, 'Mezzosoprano')).map((p) => p.nombre)).toEqual(['Soprano y mezzosoprano', 'Tenor y bajo'])
    expect(leerPartes(decirVoz(cerrada, 1, 'Soprano')).map((p) => p.nombre)).toEqual(['Soprano 1 y 2', 'Tenor y bajo'])
  })

  it('acepta cualquier otro nombre, y lo escribe sin romper el archivo', () => {
    const solo = llamarParte(ttbb, 'P1', 'Solo <b> & coro')
    expect(despues(solo)).toEqual(['Solo <b> & coro', 'Tenor 2', 'Bajo 1', 'Bajo 2', 'Piano'])
    expect(solo).toContain('<part-name>Solo &lt;b&gt; &amp; coro</part-name>')
  })
})
