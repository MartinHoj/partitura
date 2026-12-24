// Genera el ejemplo: Himno a la Alegría (Beethoven, texto de Schiller), de dominio público.
// Repite la melodía cuatro veces para tener el largo de una canción real.
import { writeFileSync } from 'node:fs'

const A = ['E E F G', 'G F E D', 'C C D E', 'E. D/ D2']
const B = ['E E F G', 'G F E D', 'C C D E', 'D. C/ C2']
const C = ['D D E C', 'D E/( F/) E C', 'D E/( F/) E D', 'C D G-2']
const melodia = [...A, ...B, ...C, ...B]
const acordes = ['C G', 'G G', 'C G', 'C G', 'C G', 'G G', 'C G', 'G C', 'G C', 'G C', 'G E', 'Am D', 'C G', 'G G', 'C G', 'G C']
const texto = `Freu- de, schö- ner Göt- ter- fun- ken, Toch- ter aus E- ly- si- um,
wir be- tre- ten feu- er- trun- ken, Himm- li- sche, dein Hei- lig- tum.
Dei- ne Zau- ber bin- den wie- der, was die Mo- de streng ge- teilt;
al- le Men- schen wer- den Brü- der, wo dein sanf- ter Flü- gel weilt.`.split(/\s+/)
const triadas = { C: ['C4', 'E4', 'G4'], G: ['B3', 'D4', 'G4'], E: ['B3', 'E4', 'G#4'], Am: ['C4', 'E4', 'A4'], D: ['A3', 'D4', 'F#4'] }
const bajos = { C: 'C3', G: 'G2', E: 'E3', Am: 'A2', D: 'D3' }
const TIPOS = { 1: 'eighth', 2: 'quarter', 3: 'quarter', 4: 'half' }

const altura = (n) => {
  const [, paso, alt, oct] = n.match(/^([A-G])(#?)(\d)$/)
  return `<pitch><step>${paso}</step>${alt ? '<alter>1</alter>' : ''}<octave>${oct}</octave></pitch>`
}
const nota = (n, dur, { voz = 1, pent = 1, extra = '', letra = '' } = {}) =>
  `<note>${altura(n)}<duration>${dur}</duration><voice>${voz}</voice><type>${TIPOS[dur]}</type>${dur === 3 ? '<dot/>' : ''}<staff>${pent}</staff>${extra}${letra}</note>`
const cifrado = (c) => `<harmony><root><root-step>${c[0]}</root-step></root><kind text="${c.slice(1)}">${c.endsWith('m') ? 'minor' : 'major'}</kind></harmony>`

const voz = [], piano = []
let silaba = 0
for (let i = 0; i < 64; i++) {
  if (i % 16 === 0) silaba = 0
  const [c1, c2] = acordes[i % 16].split(' ')
  const inicio = i ? '' : '<attributes><divisions>2</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time>'
  let tiempo = 0, dentroDeLigadura = false, segundo = false
  const notas = melodia[i % 16].split(' ').map((t) => {
    const [, paso, grave, marca, resto] = t.match(/^([A-G])(-?)([./2]?)([()]?)$/)
    const dur = { '.': 3, '/': 1, 2: 4, '': 2 }[marca]
    let letra = ''
    if (!dentroDeLigadura) {
      const s = texto[silaba++] ?? ''
      const anterior = texto[silaba - 2]?.endsWith('-')
      const sigue = s.endsWith('-')
      letra = `<lyric><syllabic>${sigue ? (anterior ? 'middle' : 'begin') : anterior ? 'end' : 'single'}</syllabic><text>${s.replace(/-$/, '')}</text></lyric>`
    }
    if (resto === '(') dentroDeLigadura = true
    if (resto === ')') dentroDeLigadura = false
    const extra = resto ? `<notations><slur type="${resto === '(' ? 'start' : 'stop'}" number="1"/></notations>` : ''
    let antes = tiempo === 0 ? cifrado(c1) : ''
    if (tiempo >= 4 && !segundo && c2 !== c1) { antes = cifrado(c2); segundo = true }
    tiempo += dur
    return antes + nota(paso + (grave ? 3 : 4), dur, { extra, letra })
  })
  voz.push(`<measure number="${i + 1}">${inicio && inicio + '<clef><sign>G</sign><line>2</line></clef></attributes>'}${notas.join('')}</measure>`)
  const derecha = [c1, c2].flatMap((c) => [0, 1, 2, 1].map((g, k) =>
    nota(triadas[c][g], 1, { extra: `<beam number="1">${['begin', 'continue', 'continue', 'end'][k]}</beam>` })))
  const izquierda = [c1, c2].map((c) => nota(bajos[c], 4, { voz: 5, pent: 2 }))
  piano.push(`<measure number="${i + 1}">${inicio && inicio + '<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>'}${derecha.join('')}<backup><duration>8</duration></backup>${izquierda.join('')}</measure>`)
}
writeFileSync(new URL('../public/ejemplos/himno-a-la-alegria.musicxml', import.meta.url), `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0"><work><work-title>Himno a la Alegría</work-title></work><identification><creator type="composer">L. van Beethoven</creator><creator type="lyricist">F. Schiller</creator></identification><part-list><score-part id="P1"><part-name>Voz</part-name></score-part><score-part id="P2"><part-name>Piano</part-name></score-part></part-list>
<part id="P1">${voz.join('\n')}</part>
<part id="P2">${piano.join('\n')}</part></score-partwise>
`)
