// @vitest-environment jsdom
import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { identificar, interpretar, tituloDeArchivo } from './importar'

const xml = (cabecera = '') =>
  `<?xml version="1.0"?><score-partwise version="4.0">${cabecera}<part-list/><part id="P1"><measure number="1"/></part></score-partwise>`

describe('interpretar', () => {
  it('reconoce un PDF aunque le falte la extensión y arma un título legible', () => {
    const r = interpretar('Motivos_de  un_sentimiento.pdf', strToU8('%PDF-1.7\n...'))
    expect(r).toMatchObject({ version: 'pdf', titulo: 'Motivos de un sentimiento' })
    expect(interpretar('descarga', strToU8('%PDF-1.4')).version).toBe('pdf')
  })

  it('toma título y autor del MusicXML', () => {
    const cabecera = '<work><work-title> Himno </work-title></work><identification><creator type="lyricist">S</creator><creator type="composer">B</creator></identification>'
    expect(interpretar('x.xml', strToU8(xml(cabecera)))).toMatchObject({ version: 'digital', titulo: 'Himno', autor: 'B' })
  })

  it('usa el nombre del archivo si el MusicXML no trae título', () => {
    expect(interpretar('Zamba_del_grillo.musicxml', strToU8(xml())).titulo).toBe('Zamba del grillo')
  })

  it('abre un .mxl siguiendo su índice', () => {
    const mxl = zipSync({
      'META-INF/container.xml': strToU8('<container><rootfiles><rootfile full-path="partes/obra.xml"/></rootfiles></container>'),
      'otra.xml': strToU8('<nada/>'),
      'partes/obra.xml': strToU8(xml('<movement-title>Desde adentro</movement-title>')),
    })
    expect(interpretar('a.mxl', mxl).titulo).toBe('Desde adentro')
  })

  it('lee MusicXML en UTF-16', () => {
    const texto = xml('<movement-title>Canción</movement-title>')
    const bytes = new Uint8Array(2 + texto.length * 2)
    bytes.set([0xff, 0xfe])
    for (let i = 0; i < texto.length; i++) bytes.set([texto.charCodeAt(i) & 255, texto.charCodeAt(i) >> 8], 2 + i * 2)
    expect(interpretar('a.xml', bytes).titulo).toBe('Canción')
  })

  it('explica qué hacer con un archivo de MuseScore', () => {
    expect(() => interpretar('a.mscz', zipSync({ 'a.mscx': strToU8('<museScore/>') }))).toThrow(/exportalo como MusicXML/)
  })

  it.each([
    ['una foto', strToU8('\u00ff\u00d8\u00ff', true), /No es un PDF/],
    ['un archivo vacío', new Uint8Array(), /No es un PDF/],
    ['un XML cortado', strToU8(xml().slice(0, -10)), /dañado/],
    ['un zip roto', strToU8('PK\u0003\u0004roto', true), /dañado/],
  ])('rechaza %s', (_, bytes, mensaje) => {
    expect(() => interpretar('x', bytes)).toThrow(mensaje)
  })
})

describe('identificar', () => {
  it('da el mismo identificador al mismo compás en todas las partes', () => {
    const r = identificar('<score-partwise><part-list/><part id="P1"><measure number="0"><x/></measure><measure number="1" id="viejo"></measure></part><part id="P2"><measure number="0"/></part></score-partwise>')
    expect(r.match(/<measure[^>]*>/g)).toEqual(['<measure id="c1" number="0">', '<measure id="c2" number="1">', '<measure id="c1" number="0"/>'])
  })

  it('numera las notas sin repetir entre partes', () => {
    const r = identificar('<score-partwise><part id="P1"><measure><note><rest/></note><note id="x"/></measure></part><part id="P2"><measure><note/></measure></part></score-partwise>')
    expect(r.match(/<note[^>]*>/g)).toEqual(['<note id="n1">', '<note id="n2"/>', '<note id="n3"/>'])
  })

  it('no reinicia la cuenta en partituras organizadas por compás', () => {
    const r = identificar('<score-timewise><measure number="1"><part id="P1"/></measure><measure number="2"><part id="P1"/></measure></score-timewise>')
    expect(r.match(/id="c\d+"/g)).toEqual(['id="c1"', 'id="c2"'])
  })
})

it('no usa como título el nombre que pone WhatsApp', () => {
  expect(['DOC-20261225-WA0003.pdf', 'DOC-20261225-WA0003.', 'doc-20261225-wa12'].map(tituloDeArchivo)).toEqual(Array(3).fill('Partitura de WhatsApp'))
  expect(tituloDeArchivo('Doc-final.pdf')).toBe('Doc-final')
})
