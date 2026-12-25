import type { AjusteDeParte } from './datos'

/** Una línea o instrumento de la partitura digital. */
export interface Parte { id: string; nombre: string; pentagramas: number }

export type Ajustes = Record<string, AjusteDeParte>

// Trabaja sobre el texto y no sobre el documento: corre en un worker, donde no hay DOMParser.
const PARTE = /(<part\s[^>]*?id=(["'])(.*?)\2[^>]*>)([\s\S]*?)<\/part>/g
const LISTADA = /<score-part\s[^>]*?id=(["'])(.*?)\1[^>]*>([\s\S]*?)<\/score-part>/g

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const legible = (s: string) => s.replace(/&(amp|lt|gt|quot|apos);/g, (_, e: string) => ENTIDADES[e]!).replace(/\s+/g, ' ').trim()

export function leerPartes(musicxml: string): Parte[] {
  const pentagramas = new Map<string, number>()
  for (const [, , , id, musica] of musicxml.matchAll(PARTE)) {
    for (const [, n] of musica!.matchAll(/<staves>\s*(\d+)/g)) pentagramas.set(id!, Math.max(pentagramas.get(id!) ?? 1, Number(n)))
  }
  const nombres: string[] = []
  return [...musicxml.matchAll(LISTADA)].map(([, , id, datos], i) => {
    const leido = legible(/<part-name[^>]*>([^<]*)/.exec(datos!)?.[1] ?? '') || `Parte ${i + 1}`
    const nombre = leido === 'Voice' ? 'Voz' : leido // Así las llama el conversor.
    nombres.push(nombre)
    const repetida = nombres.filter((n) => n === nombre).length
    return { id: id!, nombre: repetida > 1 ? `${nombre} ${repetida}` : nombre, pentagramas: pentagramas.get(id!) ?? 1 }
  })
}

/** La parte que seguramente canta: la que tiene letra o nombre de voz. `antes` es la que eligió en otra obra. */
export function proponerParte(musicxml: string, partes: Parte[], antes?: string): Parte | undefined {
  const conLetra = new Set([...musicxml.matchAll(PARTE)].filter(([, , , , musica]) => musica!.includes('<lyric')).map(([, , , id]) => id))
  return partes.find((p) => p.nombre === antes)
    ?? partes.find((p) => conLetra.has(p.id) && esCantada(p.nombre))
    ?? partes.find((p) => conLetra.has(p.id))
    ?? partes.find((p) => esCantada(p.nombre))
    ?? partes[0]
}

/** Si en la parte hay notas juntas, como soprano y contralto en un mismo pentagrama. */
export function tieneDosVoces(musicxml: string, id: string): boolean {
  const musica = [...musicxml.matchAll(PARTE)].find((p) => p[3] === id)?.[4] ?? ''
  return musica.includes('<chord') || new Set([...musica.matchAll(/<voice>\s*(\w+)/g)].map(([, v]) => v)).size > 1
}

const VOCES = /vo[zc]|sopran|contralt|\balto|tenor|bar[ií]t|\bbajo|\bbass\b|coro|choir|canto|cant|solista/i
export const esCantada = (nombre: string) => VOCES.test(nombre)

const visibles = (partes: Parte[], ajustes: Ajustes) => {
  const quedan = partes.filter((p) => !ajustes[p.id]?.oculta)
  return quedan.length ? quedan : partes
}

/** Qué número tiene, en la partitura completa, cada pentagrama a la vista. */
export function pentagramasVisibles(partes: Parte[], ajustes: Ajustes = {}): number[] {
  const seVen = new Set(visibles(partes, ajustes))
  let n = 0
  return partes.flatMap((p) => Array.from({ length: p.pentagramas }, () => n++).filter(() => seVen.has(p)))
}

/** Tramos de compases que no se ven, contados desde 1. */
export type Ocultos = [number, number][]

export const estaOculto = (compas: number, ocultos: Ocultos = []) => ocultos.some(([a, b]) => compas >= a && compas <= b)

/** Suma un tramo y lo junta con los que toca. */
export function ocultar(ocultos: Ocultos = [], desde: number, hasta: number): Ocultos {
  const juntos: Ocultos = []
  for (const [a, b] of [...ocultos, [Math.min(desde, hasta), Math.max(desde, hasta)] as [number, number]].sort((x, y) => x[0] - y[0])) {
    const ultimo = juntos.at(-1)
    if (ultimo && a <= ultimo[1] + 1) ultimo[1] = Math.max(ultimo[1], b)
    else juntos.push([a, b])
  }
  return juntos
}

/** El mismo compás o, si está oculto, el que quedó a la vista antes. */
export function compasALaVista(compas: string, ocultos: Ocultos = []): string {
  const n = Number(compas.slice(1))
  const tramo = ocultos.find(([a, b]) => n >= a && n <= b)
  return tramo ? `c${tramo[0] > 1 ? tramo[0] - 1 : tramo[1] + 1}` : compas
}

const COMPAS = /<measure\s[^>]*?id="c(\d+)"[^>]*(?:\/>|>([\s\S]*?)<\/measure>)/g
const ATRIBUTOS = /<attributes>([\s\S]*?)<\/attributes>/g
const ATRIBUTO = /<(divisions|key|time|staves|part-symbol|instruments|clef|staff-details|transpose|measure-style)(\s[^>]*)?(?:\/>|>[\s\S]*?<\/\1>)/g
/** El orden que pide MusicXML. */
const ORDEN = ['divisions', 'key', 'time', 'staves', 'part-symbol', 'instruments', 'clef', 'staff-details', 'transpose', 'measure-style']

function juntarAtributos(musica: string, en: Map<string, string>) {
  for (const [, atributos] of musica.matchAll(ATRIBUTOS)) {
    for (const [todo, nombre, mas = ''] of atributos!.matchAll(ATRIBUTO)) en.set(`${ORDEN.indexOf(nombre!)}${mas}`, todo)
  }
}

/** Saca los compases ocultos y deja dicho dónde. Lo que cambiaba en ellos, como la clave o la armadura, pasa al que sigue. */
function saltear(musica: string, ocultos: Ocultos, avisar: boolean): string {
  const heredados = new Map<string, string>()
  let salteados: [number, number] | undefined
  return musica.replace(COMPAS, (todo, numero: string, contenido = '') => {
    const n = Number(numero)
    if (estaOculto(n, ocultos)) {
      juntarAtributos(contenido, heredados)
      salteados = [salteados?.[0] ?? n, n]
      return ''
    }
    if (!salteados) return todo
    const [a, b] = salteados
    salteados = undefined
    const propios = /^(?:\s|<print[\s\S]*?(?:\/>|<\/print>)|<!--[\s\S]*?-->)*<attributes>[\s\S]*?<\/attributes>/.exec(contenido)?.[0]
    if (propios) juntarAtributos(propios, heredados)
    const atributos = [...heredados].sort(([x], [y]) => parseInt(x) - parseInt(y)).map(([, xml]) => xml).join('')
    heredados.clear()
    const aviso = avisar ? `<direction placement="above"><direction-type><words enclosure="rectangle">${a === b ? `sin el ${a}` : `sin ${a}–${b}`}</words></direction-type></direction>` : ''
    const apertura = todo.slice(0, todo.indexOf('>') + 1).replace(/\/>$/, '>')
    return `${apertura}${atributos && `<attributes>${atributos}</attributes>`}${aviso}${propios ? contenido.replace(propios, '') : contenido}</measure>`
  })
}

/** Arma la partitura como se quiere ver: con las partes y los compases elegidos, y cada parte en su altura. No toca lo guardado. */
export function verComo(musicxml: string, semitonos: number, ajustes: Ajustes = {}, ocultos: Ocultos = []): string {
  const partes = leerPartes(musicxml)
  const seVen = new Set(visibles(partes, ajustes).map((p) => p.id))
  const claves = new Map<string, number>()
  let primera = true
  return musicxml
    .replace(LISTADA, (todo, _c, id: string) => (seVen.has(id) || !partes.length ? todo : ''))
    .replace(PARTE, (todo, apertura: string, _c, id: string, musica: string) => {
      if (partes.length && !seVen.has(id)) return ''
      const propios = semitonos + (ajustes[id]?.semitonos ?? 0)
      const movida = propios || semitonos ? transponer(musica, propios, semitonos, claves, id) : musica
      const nueva = ocultos.length ? saltear(movida, ocultos, primera) : movida
      primera = false
      return nueva === musica ? todo : `${apertura}${nueva}</part>`
    })
}

const PASOS = 'FCGDAEB'
const ALTURA: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const ALTERACION: Record<number, string> = { [-2]: 'flat-flat', [-1]: 'flat', 0: 'natural', 1: 'sharp', 2: 'double-sharp' }
const modulo = (a: number, b: number) => ((a % b) + b) % b

/** Cuánto se corre la armadura, en quintas, para mover una música tantos semitonos con pocas alteraciones. */
export function correrArmadura(quintas: number, semitonos: number): number {
  if (semitonos % 12 === 0) return 0
  const cerca = modulo(quintas + 7 * semitonos + 6, 12) - 6
  return (cerca === -6 && quintas > 0 ? 6 : cerca) - quintas
}

interface Nombre { paso: string; alteracion: number }

/** Mueve el nombre de una nota sobre el círculo de quintas: así conserva la ortografía de la tonalidad. */
function moverNombre({ paso, alteracion }: Nombre, quintas: number): Nombre {
  let lugar = PASOS.indexOf(paso) + 7 * alteracion + quintas
  // Más de un doble sostenido o bemol no se puede escribir.
  while (Math.floor(lugar / 7) > 2) lugar -= 12
  while (Math.floor(lugar / 7) < -2) lugar += 12
  return { paso: PASOS[modulo(lugar, 7)]!, alteracion: Math.floor(lugar / 7) }
}

const valor = (xml: string, etiqueta: string) => new RegExp(`<${etiqueta}(?:\\s[^>]*)?>\\s*([^<\\s]+)`).exec(xml)?.[1]

const SIMBOLO = /<fifths>\s*(-?\d+)\s*<\/fifths>|<cancel[^>]*>[^<]*<\/cancel>|<pitch>([\s\S]*?)<\/pitch>|(<accidental(?:\s[^>]*)?>)([^<]*)<\/accidental>|<(root|bass)>([\s\S]*?)<\/\5>/g

/** Los acordes acompañan a toda la obra: no se mueven si solo se corre la parte que los trae escritos. */
function transponer(musica: string, semitonos: number, deAcordes: number, claves: Map<string, number>, id: string): string {
  let quintas = claves.get(id) ?? 0
  let antes = 0
  let ahora = 0
  const nueva = musica.replace(SIMBOLO, (todo, armadura?: string, altura?: string, apertura?: string, alteracion?: string, bajo?: string, acorde?: string) => {
    if (armadura !== undefined) {
      quintas = Number(armadura)
      return `<fifths>${quintas + correrArmadura(quintas, semitonos)}</fifths>`
    }
    if (altura !== undefined) {
      const nota = { paso: valor(altura, 'step') ?? 'C', alteracion: Math.round(Number(valor(altura, 'alter') ?? 0)) }
      const movida = moverNombre(nota, correrArmadura(quintas, semitonos))
      antes = nota.alteracion
      ahora = movida.alteracion
      const suena = 12 * Number(valor(altura, 'octave') ?? 4) + ALTURA[nota.paso]! + nota.alteracion + semitonos
      const octava = (suena - ALTURA[movida.paso]! - movida.alteracion) / 12
      return `<pitch><step>${movida.paso}</step>${ahora ? `<alter>${ahora}</alter>` : ''}<octave>${octava}</octave></pitch>`
    }
    if (apertura !== undefined) return `${apertura}${antes === ahora ? alteracion : ALTERACION[ahora]}</accidental>`
    if (bajo !== undefined && acorde !== undefined) {
      const paso = valor(acorde, `${bajo}-step`)
      if (!paso || !PASOS.includes(paso)) return todo
      const m = moverNombre({ paso, alteracion: Number(valor(acorde, `${bajo}-alter`) ?? 0) }, correrArmadura(quintas, deAcordes))
      return `<${bajo}><${bajo}-step>${m.paso}</${bajo}-step>${m.alteracion ? `<${bajo}-alter>${m.alteracion}</${bajo}-alter>` : ''}</${bajo}>`
    }
    return '' // <cancel>: la armadura anterior ya no es esa.
  })
  claves.set(id, quintas)
  return nueva
}

const MAYORES = ['Do♭', 'Sol♭', 'Re♭', 'La♭', 'Mi♭', 'Si♭', 'Fa', 'Do', 'Sol', 'Re', 'La', 'Mi', 'Si', 'Fa♯', 'Do♯', 'Sol♯', 'Re♯', 'La♯']

export interface Tonalidad { quintas: number; menor: boolean }

/** La tonalidad con la que empieza la obra. Una conversión no dice si es menor: lo dice el final. */
export function leerTonalidad(musicxml: string): Tonalidad {
  const quintas = Number(/<fifths>\s*(-?\d+)/.exec(musicxml)?.[1] ?? 0)
  const modo = /<mode>\s*(\w+)/.exec(musicxml)?.[1]
  if (modo === 'major' || modo === 'minor') return { quintas, menor: modo === 'minor' }
  const acorde = musicxml.lastIndexOf('<root>')
  const ultima = acorde >= 0 ? musicxml.slice(acorde) : musicxml.slice(Math.max(0, musicxml.lastIndexOf('<pitch>')))
  const [paso, alteracion] = acorde >= 0 ? [valor(ultima, 'root-step'), valor(ultima, 'root-alter')] : [valor(ultima, 'step'), valor(ultima, 'alter')]
  const lugar = paso ? PASOS.indexOf(paso) - 1 + 7 * Number(alteracion ?? 0) : quintas
  return { quintas, menor: lugar === quintas + 3 }
}

export function nombrarTonalidad({ quintas, menor }: Tonalidad, semitonos = 0): string {
  const armadura = quintas + correrArmadura(quintas, semitonos)
  return `${MAYORES[armadura + 7 + (menor ? 3 : 0)]} ${menor ? 'menor' : 'mayor'}`
}
