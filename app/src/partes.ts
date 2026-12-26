import type { AjusteDeParte } from './datos'
import { abreviar, juntarNombres, leerCoro, numerar, reconocer, type Cuerda, type Escrita, type Voz } from './voces'

/** Una línea o instrumento de la partitura digital. */
export interface Parte {
  id: string
  nombre: string
  pentagramas: number
  /** Las voces del coro que canta. Ninguna si es un instrumento. */
  voces: Voz[]
  /** Cómo se llama en el dibujo, y en los renglones que siguen, si no es como dice el archivo. */
  rotulo?: { nombre: string; corto: string }
}

export type Ajustes = Record<string, AjusteDeParte>

// Trabaja sobre el texto y no sobre el documento: corre en un worker, donde no hay DOMParser.
const PARTE = /(<part\s[^>]*?id=(["'])(.*?)\2[^>]*>)([\s\S]*?)<\/part>/g
const LISTADA = /<score-part\s[^>]*?id=(["'])(.*?)\1[^>]*>([\s\S]*?)<\/score-part>/g

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const legible = (s: string) => s.replace(/&(amp|lt|gt|quot|apos);/g, (_, e: string) => ENTIDADES[e]!).replace(/\s+/g, ' ').trim()

let ultimas: { musicxml: string; partes: Parte[] } | undefined

export function leerPartes(musicxml: string): Parte[] {
  if (ultimas?.musicxml !== musicxml) ultimas = { musicxml, partes: mirarPartes(musicxml) }
  return ultimas.partes
}

function mirarPartes(musicxml: string): Parte[] {
  const musicas = new Map([...musicxml.matchAll(PARTE)].map(([, , , id, musica]) => [id!, musica!]))
  const escritas = [...musicxml.matchAll(LISTADA)].map(([, , id, datos]) => {
    const musica = musicas.get(id!) ?? ''
    return {
      id: id!,
      leido: legible(/<part-name[^>]*>([^<]*)/.exec(datos!)?.[1] ?? ''),
      corto: legible(/<part-abbreviation[^>]*>([^<]*)/.exec(datos!)?.[1] ?? ''),
      pentagramas: Math.max(1, ...[...musica.matchAll(/<staves>\s*(\d+)/g)].map(([, n]) => Number(n))),
      musica,
    }
  })
  const coro = leerCoro(escritas)
  const nombres: string[] = []
  return escritas.map(({ id, leido, corto, pentagramas }, i) => {
    const voces = coro.filter((v) => v.parte === id)
    const nombre = voces.length ? juntarNombres(voces.map((v) => v.nombre)) : leido || `Parte ${i + 1}`
    nombres.push(nombre)
    const repetida = nombres.filter((n) => n === nombre).length
    const parte: Parte = { id, nombre: repetida > 1 ? `${nombre} ${repetida}` : nombre, pentagramas, voces }
    // Un nombre propio de la partitura, como “Tenor I”, se dibuja como está.
    const deducida = voces.some((v) => v.deducida || !v.cuerda)
    if (voces.length && (deducida || leido === nombre)) {
      parte.rotulo = pentagramas > 1 ? { nombre: 'Coro', corto: '' } : { nombre: voces.map((v) => v.nombre).join('\n'), corto: (!deducida && corto) || voces.map(abreviar).join('\n') }
    }
    return parte
  })
}

/** Todo lo que puede ser “mi parte”: cada voz del coro por separado, y las demás partes enteras. */
export const vocesDe = (partes: Parte[]): Voz[] => partes.flatMap((p) => (p.voces.length ? p.voces : [{ parte: p.id, nombre: p.nombre }]))

/** La voz que seguramente canta: la que tiene letra o nombre de voz. `antes` es la que eligió en otra obra. */
export function proponerVoz(musicxml: string, voces: Voz[], antes?: string): Voz | undefined {
  const conLetra = new Set([...musicxml.matchAll(PARTE)].filter(([, , , , musica]) => musica!.includes('<lyric')).map(([, , , id]) => id))
  const cuerda = antes && reconocer(antes)?.[0]?.cuerda
  const esCantada = (v: Voz) => !!v.cuerda || CANTADA.test(v.nombre)
  return voces.find((v) => v.nombre === antes)
    ?? voces.find((v) => v.cuerda && v.cuerda === cuerda)
    ?? voces.find((v) => conLetra.has(v.parte) && esCantada(v))
    ?? voces.find((v) => conLetra.has(v.parte))
    ?? voces.find(esCantada)
    ?? voces[0]
}

/** Si en la parte hay notas juntas, como soprano y contralto en un mismo pentagrama. */
export function tieneDosVoces(musicxml: string, id: string): boolean {
  const musica = [...musicxml.matchAll(PARTE)].find((p) => p[3] === id)?.[4] ?? ''
  return musica.includes('<chord') || new Set([...musica.matchAll(/<voice>\s*(\w+)/g)].map(([, v]) => v)).size > 1
}

const CANTADA = /vo[zc]|coro|choir|canto|cant|solista/i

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

const escapar = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

/** Escribe el nombre de una parte en la lista de partes. */
function rotular(listada: string, rotulo: Parte['rotulo']): string {
  if (!rotulo) return listada
  const nombre = `<part-name>${escapar(rotulo.nombre)}</part-name>${rotulo.corto && `<part-abbreviation>${escapar(rotulo.corto)}</part-abbreviation>`}`
  const limpia = listada.replace(/\s*<(part-name-display|part-abbreviation|part-abbreviation-display)(?=[\s/>])[^>]*(?:\/>|>[\s\S]*?<\/\1>)/g, '')
  const conNombre = limpia.replace(/<part-name(?:\s[^>]*)?(?:\/>|>[\s\S]*?<\/part-name>)/, () => nombre)
  return conNombre === limpia ? limpia.replace(/>/, () => `>${nombre}`) : conNombre
}

/** El dato que lleva, en el archivo, una partitura sacada de otra con una sola voz. */
export const ES_PARTICHELLA = 'partichella'
const esPartichella = (musicxml: string) => musicxml.includes(`name="${ES_PARTICHELLA}"`)

/** Compases seguidos en los que no canta, contados desde 1. Un cambio o una indicación empieza otro tramo. */
function buscarSilencios(musica: string): Ocultos {
  const tramos: Ocultos = []
  let seguido = false
  for (const [todo, numero, contenido = ''] of musica.matchAll(COMPAS)) {
    const notas = contenido.match(/<note[\s>][\s\S]*?<\/note>/g) ?? []
    const calla = notas.length > 0 && notas.every((n) => n.includes('<rest')) && !/<(?:harmony|barline|fermata)[\s/>]/.test(contenido) && !/^[^>]*implicit="yes"/.test(todo)
    const ultimo = tramos.at(-1)
    if (calla && seguido && ultimo && !/<(?:attributes|direction|sound)[\s/>]/.test(contenido)) ultimo[1] = Number(numero)
    else if (calla) tramos.push([Number(numero), Number(numero)])
    seguido = calla
  }
  return tramos.filter(([a, b]) => b > a)
}

/** En una partichella, los silencios largos se dibujan como un solo compás con su número encima. */
function juntarSilencios(musica: string): string {
  const tramos = buscarSilencios(musica)
  return musica.replace(COMPAS, (todo, numero: string, contenido = '') => {
    const tramo = tramos.find(([a]) => a === Number(numero))
    if (!tramo) return todo
    const cuantos = `<measure-style><multiple-rest>${tramo[1] - tramo[0] + 1}</multiple-rest></measure-style>`
    const nuevo = contenido.includes('</attributes>') ? contenido.replace('</attributes>', `${cuantos}</attributes>`) : `<attributes>${cuantos}</attributes>${contenido}`
    return `${todo.slice(0, todo.indexOf('>') + 1)}${nuevo}</measure>`
  })
}

/** Los tramos que se dibujan como un solo compás. Ninguno, si no es una partichella. */
export function silenciosJuntos(musicxml: string, ocultos: Ocultos = []): Ocultos {
  if (!esPartichella(musicxml)) return []
  const musica = [...musicxml.matchAll(PARTE)][0]?.[4] ?? ''
  return buscarSilencios(ocultos.length ? saltear(musica, ocultos, true) : musica)
}

/** El compás donde está dibujado otro: el mismo, o el primero de su tramo de silencio. */
export function compasDibujado(compas: string, silencios: Ocultos): string {
  const n = Number(compas.slice(1))
  return `c${silencios.find(([a, b]) => n >= a && n <= b)?.[0] ?? n}`
}

/** El último compás que muestra lo que se tocó: en un silencio largo, donde termina. */
export function hastaDonde(compas: string, silencios: Ocultos): number {
  const n = Number(compas.slice(1))
  return silencios.find(([a, b]) => n >= a && n <= b)?.[1] ?? n
}

/** Cambia el nombre de algunas partes en el archivo. */
export const nombrarPartes = (musicxml: string, nombres: Map<string, string>): string =>
  musicxml.replace(LISTADA, (todo, _c, id: string) => (nombres.has(id) ? rotular(todo, { nombre: nombres.get(id)!, corto: '' }) : todo))

/** Los nombres de todas las voces quedan escritos: así, cambiar una no cambia lo que se deduce de las otras. */
function escribirVoces(musicxml: string, voces: Voz[], quienes: (Partial<Escrita> | undefined)[]): string {
  const nombres = numerar(quienes.filter((q): q is Escrita => !!q?.cuerda))
  const porParte = new Map<string, string[]>()
  voces.forEach((v, i) => quienes[i]?.cuerda && porParte.set(v.parte, [...(porParte.get(v.parte) ?? []), nombres.shift()!]))
  return nombrarPartes(musicxml, new Map([...porParte].map(([id, suyos]) => [id, juntarNombres(suyos)])))
}

const escritasDe = (voces: Voz[]) => voces.map(({ cuerda, nombre }): Partial<Escrita> => ({ cuerda, numero: Number(nombre.split(' ')[1]) || undefined }))

/** Dice qué canta una de las voces de `vocesDe`. Si el número ya era de otra igual, se lo cambian. */
export function decirVoz(musicxml: string, cual: number, cuerda: Cuerda, numero?: number): string {
  const voces = vocesDe(leerPartes(musicxml))
  const quienes = escritasDe(voces)
  const esta = quienes[cual]!
  if (esta.cuerda === cuerda) {
    const otra = quienes.find((q) => q !== esta && q.cuerda === cuerda && q.numero === numero)
    if (otra) otra.numero = esta.numero
    esta.numero = numero
  } else {
    const deAntes = esta.cuerda
    esta.cuerda = cuerda
    for (const q of quienes) if (q.cuerda === cuerda || q.cuerda === deAntes) q.numero = undefined
    esta.numero = numero
  }
  return escribirVoces(musicxml, voces, quienes)
}

/** Le pone otro nombre a una parte entera, como “Solista” o “Piano”. */
export function llamarParte(musicxml: string, id: string, nombre: string): string {
  const voces = vocesDe(leerPartes(musicxml))
  const quienes = escritasDe(voces).map((q, i) => (voces[i]!.parte === id ? undefined : q))
  return nombrarPartes(escribirVoces(musicxml, voces, quienes), new Map([[id, nombre]]))
}

/** Arma la partitura como se quiere ver: con las partes y los compases elegidos, y cada parte en su altura. No toca lo guardado. `todos`: con cada compás de silencio aparte, para corregirlos. */
export function verComo(musicxml: string, semitonos: number, ajustes: Ajustes = {}, ocultos: Ocultos = [], todos = false): string {
  const partes = leerPartes(musicxml)
  const seVen = new Set(visibles(partes, ajustes).map((p) => p.id))
  const claves = new Map<string, number>()
  const juntar = !todos && esPartichella(musicxml)
  let primera = true
  return musicxml
    .replace(LISTADA, (todo, _c, id: string) => (seVen.has(id) ? rotular(todo, partes.find((p) => p.id === id)!.rotulo) : ''))
    .replace(PARTE, (todo, apertura: string, _c, id: string, musica: string) => {
      if (partes.length && !seVen.has(id)) return ''
      const propios = semitonos + (ajustes[id]?.semitonos ?? 0)
      const movida = propios || semitonos ? transponer(musica, propios, semitonos, claves, id) : musica
      const salteada = ocultos.length ? saltear(movida, ocultos, primera) : movida
      const nueva = juntar ? juntarSilencios(salteada) : salteada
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
