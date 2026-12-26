// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { compasesDudosos } from './corregir'
import type { Marca } from './datos'
import { identificar } from './importar'
import { llevarMarcas, loQueFalta, sacarPartichella, type Opciones } from './partichella'
import { compasDibujado, leerPartes, silenciosJuntos, verComo, vocesDe } from './partes'

/** “C4”, “F#5” o “-”, con su duración en corcheas. */
function n(altura: string, dura = 2, { voz = 1, pentagrama = 0, letra = '', junto = false, dentro = '', notas = '' } = {}) {
  const [, paso, signo, octava] = /^([A-G])([#b]?)(\d)$/.exec(altura) ?? []
  const que = paso ? `<pitch><step>${paso}</step>${signo ? `<alter>${signo === '#' ? 1 : -1}</alter>` : ''}<octave>${octava}</octave></pitch>` : '<rest/>'
  return `<note>${junto ? '<chord/>' : ''}${que}<duration>${dura}</duration>${dentro}<voice>${voz}</voice>${pentagrama ? `<staff>${pentagrama}</staff>` : ''}${notas && `<notations>${notas}</notations>`}${letra && `<lyric><text>${letra}</text></lyric>`}</note>`
}
const atras = (d = 8) => `<backup><duration>${d}</duration></backup>`
const SILENCIO = '<note><rest measure="yes"/><duration>8</duration><voice>1</voice></note>'
const CLAVES = { sol: '<sign>G</sign><line>2</line>', fa: '<sign>F</sign><line>4</line>' }
const inicio = (claves: (keyof typeof CLAVES)[], divisiones = 2) => `<attributes><divisions>${divisiones}</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time>${claves.length > 1 ? `<staves>${claves.length}</staves>` : ''}${claves.map((c, i) => `<clef number="${i + 1}">${CLAVES[c]}</clef>`).join('')}</attributes>`
const indicacion = (que: string, resto = '') => `<direction><direction-type>${que}</direction-type>${resto}</direction>`
const obra = (...partes: [string, string[]][]) => identificar(`<score-partwise><part-list>${partes.map(([nombre], i) => `<score-part id="P${i + 1}"><part-name>${nombre}</part-name></score-part>`).join('')}</part-list>${partes.map(([, cs], i) => `<part id="P${i + 1}">${cs.map((c, k) => `<measure number="${k + 1}">${c}</measure>`).join('')}</part>`).join('')}</score-partwise>`)

/** Saca una voz por su nombre y la lee como la leería la app. */
function sacar(xml: string, nombre: string, opciones: Partial<Opciones> = {}) {
  const voz = vocesDe(leerPartes(xml)).find((v) => v.nombre === nombre)!
  const { musicxml, sinLetra } = sacarPartichella(xml, voz, { titulo: `Obra (${nombre})`, conAcordes: true, conLetraAjena: true, ...opciones })
  const lista = identificar(musicxml)
  const doc = new DOMParser().parseFromString(lista, 'application/xml')
  expect(doc.querySelector('parsererror')).toBeNull()
  expect(compasesDudosos(doc)).toEqual([])
  const compases = [...doc.querySelectorAll('measure')]
  const escrito = compases.map((c) => [...c.querySelectorAll('note')].map((x) => {
    const de = (e: string) => x.querySelector(e)?.textContent ?? ''
    return `${x.querySelector('rest') ? '-' : de('step') + ({ 1: '#', '-1': 'b' }[de('alter')] ?? '') + de('octave')}${de('lyric text') && `:${de('lyric text')}`}`
  }).join(' '))
  return { xml: lista, doc, compases, escrito, sinLetra }
}

describe('una parte para cada voz', () => {
  const canto = [n('C5', 2, { letra: 'can' }), n('D5', 2, { letra: 'ta' }), n('E5', 4, { letra: 'ya' })].join('')
  const xml = obra(
    ['Soprano', [inicio(['sol']) + indicacion('<words>Andante</words>', '<sound tempo="80"/>') + indicacion('<dynamics><p/></dynamics>') + canto, indicacion('<rehearsal>A</rehearsal>') + canto, '<barline location="left"><repeat direction="forward"/></barline>' + SILENCIO, SILENCIO + '<barline location="right"><repeat direction="backward"/></barline>', canto]],
    ['Tenor', [inicio(['sol'], 4) + n('C4', 4) + n('D4', 4) + n('E4', 8), n('C4', 16), '<note><rest measure="yes"/><duration>16</duration></note>', '<note><rest measure="yes"/><duration>16</duration></note>', n('G4', 4) + n('G4', 4) + n('G4', 8)]],
    ['Piano', [inicio(['sol', 'fa']) + '<harmony><root><root-step>C</root-step></root><kind>major</kind></harmony>' + n('C4', 8, { pentagrama: 1 }) + atras() + n('C3', 8, { pentagrama: 2, voz: 5 }), ...Array(4).fill(n('C4', 8, { pentagrama: 1 })) as string[]]],
  )

  it('queda solo esa voz, con su nombre, su título y todos los compases', () => {
    const { doc, compases, escrito, xml: salida } = sacar(xml, 'Tenor')
    expect([...doc.querySelectorAll('part, score-part')].map((e) => e.id)).toEqual(['P2', 'P2'])
    expect(doc.querySelector('work-title')!.textContent).toBe('Obra (Tenor)')
    expect(leerPartes(salida).map((p) => p.nombre)).toEqual(['Tenor'])
    expect(compases.map((c) => c.id)).toEqual(['c1', 'c2', 'c3', 'c4', 'c5'])
    expect(escrito.map((c) => c.replace(/:\S+/g, ''))).toEqual(['C4 D4 E4', 'C4', '-', '-', 'G4 G4 G4'])
  })

  it('trae lo que vale para todos y estaba escrito arriba de la primera parte', () => {
    const { compases } = sacar(xml, 'Tenor')
    expect(compases[0]!.querySelector('words')!.textContent).toBe('Andante')
    expect(compases[0]!.querySelector('sound')!.getAttribute('tempo')).toBe('80')
    expect(compases[0]!.querySelector('dynamics')).toBeNull()
    expect(compases[1]!.querySelector('rehearsal')!.textContent).toBe('A')
    expect(compases[2]!.firstElementChild!.outerHTML).toContain('forward')
    expect(compases[3]!.lastElementChild!.outerHTML).toContain('backward')
    // No se repite lo que la voz ya tenía.
    expect(sacar(xml, 'Soprano').doc.querySelectorAll('words, rehearsal, repeat')).toHaveLength(4)
  })

  it('toma la letra de otra voz solo donde canta con el mismo ritmo, y avisa del resto', () => {
    const con = sacar(xml, 'Tenor')
    expect(con.escrito[0]).toBe('C4:can D4:ta E4:ya')
    expect(con.escrito[1]).toBe('C4')
    expect(con.escrito[4]).toBe('G4:can G4:ta G4:ya')
    expect(con.sinLetra).toEqual([2])
    const sin = sacar(xml, 'Tenor', { conLetraAjena: false })
    expect(sin.doc.querySelector('lyric')).toBeNull()
    expect(sin.sinLetra).toEqual([])
  })

  it('si tiene letra propia en una parte, la completa donde falta, pero no mientras sostiene una sílaba', () => {
    const sostenida = n('G4', 2, { letra: 'glo' }).replace('<lyric>', '<lyric><syllabic>begin</syllabic>') + n('A4', 6)
    const ajena = obra(['Soprano', [inicio(['sol']) + canto, canto, canto, canto, canto]], ['Tenor', [inicio(['sol']) + n('C4') + n('C4') + n('C4', 4), sostenida, n('E4', 8), n('C4', 4) + n('C4', 4), n('-') + n('D4') + n('C4', 4)]])
    expect(loQueFalta(ajena, vocesDe(leerPartes(ajena))[1]!, true).letraAjena).toBe(true)
    const { escrito, sinLetra } = sacar(ajena, 'Tenor')
    expect(escrito).toEqual(['C4:can C4:ta C4:ya', 'G4:glo A4', 'E4', 'C4 C4', '- D4 C4'])
    expect(sinLetra).toEqual([5])
    // Una palabra que quedó sin cerrar no deja muda al resto de la obra.
    const igual = obra(['Soprano', [inicio(['sol']) + canto, canto, canto]], ['Tenor', [inicio(['sol']) + sostenida, canto.replace(/<lyric>.*?<\/lyric>/g, ''), canto.replace(/<lyric>.*?<\/lyric>/g, '')]])
    expect(sacar(igual, 'Tenor').escrito).toEqual(['G4:glo A4', 'C5:can D5:ta E5:ya', 'C5:can D5:ta E5:ya'])
  })

  it('los acordes son a elección', () => {
    expect(sacar(xml, 'Tenor').compases[0]!.querySelector('harmony root-step')!.textContent).toBe('C')
    expect(sacar(xml, 'Tenor', { conAcordes: false }).doc.querySelector('harmony')).toBeNull()
  })

  it('pregunta solo lo que cambia algo', () => {
    const de = (nombre: string, canta = true) => loQueFalta(xml, vocesDe(leerPartes(xml)).find((v) => v.nombre === nombre)!, canta)
    expect(de('Tenor')).toEqual({ acordes: 'de otra', letraAjena: true })
    expect(de('Soprano')).toEqual({ acordes: 'de otra', letraAjena: false })
    expect(de('Piano', false)).toEqual({ acordes: 'suyos', letraAjena: false })
  })

  it('también saca un instrumento, con sus dos pentagramas', () => {
    const { doc, escrito } = sacar(xml, 'Piano', { conLetraAjena: false })
    expect(escrito[0]).toBe('C4 C3')
    expect(doc.querySelector('staves')!.textContent).toBe('2')
  })

  it('no toca la obra', () => {
    const antes = xml
    sacar(xml, 'Tenor')
    expect(xml).toBe(antes)
  })
})

describe('dos voces en un pentagrama', () => {
  const par = (a: string, b: string, dura = 2, mas: Parameters<typeof n>[2] = {}) => n(a, dura, mas) + n(b, dura, { junto: true })
  const hacer = (...compases: string[]) => obra(['Voice', [inicio(['sol']) + ['C5', 'D5', 'E5', 'D5'].map((x, i) => par(x, ['E4', 'F4', 'G4', 'F4'][i]!)).join(''), ...compases]], ['Voice', [inicio(['fa']) + n('C3', 8), ...compases.map(() => SILENCIO)]])

  it('separa los acordes, con lo que estaba escrito una sola vez para las dos', () => {
    const xml = hacer(par('C5', 'E4', 8, { letra: 'fin', notas: '<fermata/>', dentro: '<tie type="start"/>' }))
    const abajo = sacar(xml, 'Contralto')
    expect(abajo.escrito).toEqual(['E4 F4 G4 F4', 'E4:fin'])
    expect(abajo.compases[1]!.querySelector('fermata')).not.toBeNull()
    expect(abajo.doc.querySelector('chord, tie, stem')).toBeNull()
    expect(sacar(xml, 'Soprano').escrito).toEqual(['C5 D5 E5 D5', 'C5:fin'])
  })

  it('si se mueven distinto, sigue a cada una; donde hay una sola escrita la cantan las dos', () => {
    const xml = hacer(
      n('C5', 2, { letra: 'to' }) + n('D5', 2) + n('C5', 4, { letra: 'do' }) + atras() + n('E4', 4, { voz: 2 }) + n('F4', 4, { voz: 2 }),
      n('G4', 4) + n('A4', 4),
      n('E5', 8) + atras() + n('-', 8, { voz: 2 }),
    )
    expect(sacar(xml, 'Contralto').escrito.slice(1)).toEqual(['E4:to F4:do', 'G4 A4', '-'])
    expect(sacar(xml, 'Soprano').escrito.slice(1)).toEqual(['C5:to D5 C5:do', 'G4 A4', 'E5'])
  })

  it('si se cruzan, manda la plica', () => {
    const plica = (nota: string, que: string) => nota.replace('</voice>', `</voice><stem>${que}</stem>`)
    const xml = hacer(plica(n('D4', 8), 'up') + atras() + plica(n('G4', 8, { voz: 2 }), 'down'))
    expect(sacar(xml, 'Soprano').escrito[1]).toBe('D4')
    expect(sacar(xml, 'Contralto').escrito[1]).toBe('G4')
  })

  it('escribe la alteración que había quedado en la otra voz', () => {
    const conSigno = (nota: string, que: string) => nota.replace('<voice>', '<voice>').replace('</voice>', `</voice><accidental>${que}</accidental>`)
    const xml = hacer(conSigno(n('F#4', 4), 'sharp') + n('A4', 4) + atras() + n('-', 4, { voz: 2 }) + n('F#4', 4, { voz: 2 }))
    const { compases } = sacar(xml, 'Contralto')
    expect(compases[1]!.querySelector('accidental')?.textContent).toBe('sharp')
  })

  it('no deja ligaduras con una sola punta', () => {
    const xml = hacer(
      n('C5', 4, { notas: '<slur type="start" number="1"/>' }) + n('D5', 4, { notas: '<slur type="stop" number="1"/>' }) + atras() + n('E4', 8, { voz: 2, notas: '<slur type="start" number="2"/><tied type="start"/>', dentro: '<tie type="start"/>' }),
      par('C5', 'F4', 8),
    )
    expect(sacar(xml, 'Contralto').doc.querySelectorAll('slur, tied, tie, notations')).toHaveLength(0)
    expect(sacar(xml, 'Soprano').doc.querySelectorAll('slur')).toHaveLength(2)
  })
})

describe('un coro en dos pentagramas', () => {
  const compas = (matiz = '') => matiz
    + ['C5', 'D5', 'E5', 'D5'].map((x, i) => n(x, 2, { pentagrama: 1, letra: 'la' }) + n(['E4', 'F4', 'G4', 'F4'][i]!, 2, { pentagrama: 1, junto: true })).join('') + atras()
    + ['G3', 'A3', 'C4', 'A3'].map((x, i) => n(x, 2, { pentagrama: 2, voz: 5 }) + n(['C3', 'D3', 'E3', 'D3'][i]!, 2, { pentagrama: 2, voz: 5, junto: true })).join('')
  const xml = obra(['Piano', [inicio(['sol', 'fa']) + compas(indicacion('<dynamics><mf/></dynamics>', '<staff>1</staff>')), compas()]])

  it('deja un pentagrama con su clave, y trae la letra y los matices del otro', () => {
    const { doc, escrito } = sacar(xml, 'Tenor')
    expect(escrito[0]).toBe('G3:la A3:la C4:la A3:la')
    expect(doc.querySelectorAll('clef')).toHaveLength(1)
    expect(doc.querySelector('clef sign')!.textContent).toBe('F')
    expect(doc.querySelector('staves, staff, backup, clef[number]')).toBeNull()
    expect(doc.querySelectorAll('dynamics')).toHaveLength(1)
    expect([...new Set([...doc.querySelectorAll('voice')].map((v) => v.textContent))]).toEqual(['1'])
    expect(sacar(xml, 'Contralto').escrito[1]).toBe('E4:la F4:la G4:la F4:la')
  })
})

describe('silencios largos', () => {
  const canta = n('C4', 8)
  const partes = (compases: string[]) => obra(['Tenor', [inicio(['sol']) + canta, ...compases, canta]], ['Bajo', [inicio(['fa']) + canta, ...compases.map(() => canta), canta]])
  const larga = partes([SILENCIO, SILENCIO, indicacion('<rehearsal>B</rehearsal>') + SILENCIO, SILENCIO, SILENCIO])

  it('se dibujan juntos en la partichella y sueltos en la obra y al corregir', () => {
    const { xml } = sacar(larga, 'Tenor')
    expect(silenciosJuntos(xml)).toEqual([[2, 3], [4, 6]])
    expect([...verComo(xml, 0).matchAll(/<multiple-rest>(\d)/g)].map(([, n]) => n)).toEqual(['2', '3'])
    expect(verComo(xml, 0, {}, [], true)).not.toContain('multiple-rest')
    expect(xml).not.toContain('multiple-rest')
    expect(silenciosJuntos(larga)).toEqual([])
    expect(verComo(larga, 0)).not.toContain('multiple-rest')
  })

  it('cada compás se encuentra en el primero de los suyos', () => {
    const juntos = silenciosJuntos(sacar(larga, 'Tenor').xml)
    expect(['c1', 'c2', 'c3', 'c4', 'c6', 'c7'].map((c) => compasDibujado(c, juntos))).toEqual(['c1', 'c2', 'c2', 'c4', 'c4', 'c7'])
  })

  it('no cuenta los que están ocultos', () => {
    const { xml } = sacar(larga, 'Tenor')
    expect(silenciosJuntos(xml, [[5, 5]])).toEqual([[2, 3]])
  })
})

it('lleva solo las anotaciones de su pentagrama', () => {
  const xml = obra(['Piano', [inicio(['sol', 'fa']) + n('C4', 8, { pentagrama: 1 })]], ['Tenor', [inicio(['sol']) + n('C4', 8)]])
  const marca = (id: string, version: 'digital' | 'pdf', ...pentagramas: number[]): Marca => ({ id, obraId: 'vieja', version, herramienta: 'lapiz', grosor: 1, creada: 1, tramos: pentagramas.map((pentagrama) => ({ compas: 'c1', pentagrama, puntos: [] })) })
  const partes = leerPartes(xml)
  const marcas = [marca('a', 'digital', 2), marca('b', 'digital', 1), marca('c', 'digital', 1, 2), marca('d', 'pdf', 2)]
  const llevadas = llevarMarcas(marcas, partes, vocesDe(partes).find((v) => v.nombre === 'Tenor')!, 'nueva')
  expect(llevadas).toHaveLength(1)
  expect(llevadas[0]).toMatchObject({ obraId: 'nueva', tramos: [{ compas: 'c1', pentagrama: 0 }] })
  expect(llevadas[0]!.id).not.toBe('a')
})
