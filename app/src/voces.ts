import { simplificar } from './texto'

/** Qué se canta en un coro, de la voz más aguda a la más grave. */
export const CUERDAS = ['Soprano', 'Mezzosoprano', 'Contralto', 'Tenor', 'Barítono', 'Bajo'] as const
export type Cuerda = (typeof CUERDAS)[number]

/** Una línea cantada. Dos pueden compartir un pentagrama: la de arriba y la de abajo. */
export interface Voz {
  /** El identificador de su parte. */
  parte: string
  /** Falta si la parte tiene un solo pentagrama. */
  pentagrama?: number
  /** Falta si no comparte el pentagrama. */
  lugar?: 'arriba' | 'abajo'
  cuerda?: Cuerda
  nombre: string
  /** La partitura no lo dice: salió de la clave y de la altura de las notas. */
  deducida?: boolean
  /** Canta sola en su pentagrama, pero a veces tiene dos notas juntas. */
  sedivide?: boolean
}

export interface ParteEscrita { id: string; leido: string; pentagramas: number; musica: string }

export type Escrita = { cuerda: Cuerda; numero?: number }

const PALABRAS: [Cuerda, string][] = [
  ['Soprano', 's sop sopr soprano sopranos sopran soprani tiple tiples'],
  ['Mezzosoprano', 'm ms mz mez mezzo mezzos'],
  ['Contralto', 'a c alt alto altos alti contralto contraltos contralti contr'],
  ['Tenor', 't ten tenor tenores tenors tenore tenori'],
  ['Barítono', 'bar barit br baritono baritonos baritone baritones bariton'],
  ['Bajo', 'b bajo bajos bass basses basso bassi basse'],
]
const CUERDA_DE = new Map(PALABRAS.flatMap(([cuerda, palabras]) => palabras.split(' ').map((p) => [p, cuerda] as const)))
const NUMEROS: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, primer: 1, primero: 1, primera: 1, segundo: 2, segunda: 2, tercero: 3, tercera: 3, first: 1, second: 2, third: 3 }
const UNIONES = new Set(['y', 'e', 'and', 'und', 'et', '&', '+', '/', '-', ','])

/** Entiende “Tenor I”, “T2”, “1st Soprano”, “S.A.” y “Tenor 1 y 2”. Si hay algo que no es una voz del coro, no lo toma. */
export function reconocer(nombre: string): Escrita[] | undefined {
  const limpio = simplificar(nombre).replace(/mezzo[\s-]*soprano/g, 'mezzo').replace(/(\d)\s?(?:ro|ra|do|da|st|nd|rd|er|[ºª°])(?![a-z])/g, '$1').replace(/[.:()º°ª]/g, ' ')
  const voces: Escrita[] = []
  let previo: number | undefined
  const sumar = (cuerda: Cuerda) => {
    voces.push({ cuerda, numero: previo })
    previo = undefined
  }
  for (const [pieza] of limpio.matchAll(/[a-z]+|\d+|[^\sa-z\d]/g)) {
    const numero = NUMEROS[pieza] ?? (/^[1-8]$/.test(pieza) ? Number(pieza) : undefined)
    const ultima = voces.at(-1)
    if (UNIONES.has(pieza)) continue
    if (CUERDA_DE.has(pieza)) sumar(CUERDA_DE.get(pieza)!)
    else if (/^[smactb]{2,4}$/.test(pieza)) for (const letra of pieza) sumar(CUERDA_DE.get(letra)!)
    else if (numero === undefined) return undefined
    else if (!ultima) previo = numero
    else if (ultima.numero === undefined) ultima.numero = numero
    else voces.push({ cuerda: ultima.cuerda, numero })
  }
  return voces.length && previo === undefined ? voces : undefined
}

/** Nombres que ponen los programas cuando nadie dijo cuál es. */
const DE_VOZ = /^(?:voices?|vo[zx]|voces|vocals?|coro|choir|chorus|canto|gesang|singstimme|women|men|mujeres|hombres)\s*\d*$/
const SIN_NOMBRE = /^(?:(?:musicxml part|part|parte|staff|pentagrama|instrument|instrumento|track|pista)\s*\d*)?$/
const DE_TECLADO = /^(?:piano|organo|organ|teclado|keyboard|pianoforte)?$/

/** Lo que canta un pentagrama: si es de una voz o de dos, y qué tan agudo va. `lleno`: tiene acordes, como un piano. */
interface Pentagrama { clave: string; compartido: boolean; sedivide: boolean; lleno: boolean; arriba: number; abajo: number; todas: number }

const SEMITONOS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const numero = (xml: string, etiqueta: string) => Number(new RegExp(`<${etiqueta}(?:\\s[^>]*)?>\\s*(-?[\\d.]+)`).exec(xml)?.[1] ?? 0)
const media = (alturas: number[]) => (alturas.length ? alturas.reduce((a, b) => a + b, 0) / alturas.length : 60)

/** Con menos notas dobles que esto, es una sola voz que a veces se divide. */
const COMPARTIDO = 0.4
const LLENO = 0.05

/** Las notas escritas de un compás, por pentagrama, con el momento en que empiezan y terminan. */
function leerCompas(compas: string, pentagramas: number, claves: string[]): { altura: number; desde: number; hasta: number }[][] {
  const notas = Array.from({ length: pentagramas }, (): { altura: number; desde: number; hasta: number }[] => [])
  let [ahora, inicio] = [0, 0]
  for (const [, tipo, atributos, dentro = ''] of compas.matchAll(/<(note|backup|forward|clef)(?=[\s/>])([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/g)) {
    const dura = numero(dentro, 'duration')
    if (tipo === 'clef') {
      const i = Number(/number="(\d+)"/.exec(atributos!)?.[1] ?? 1) - 1
      claves[i] ??= `${/<sign>\s*(\w+)/.exec(dentro)?.[1]}${numero(dentro, 'line') || ''}${numero(dentro, 'clef-octave-change') < 0 ? '-8' : ''}`
    } else if (tipo === 'backup') ahora -= dura
    else if (tipo === 'forward') ahora += dura
    else if (!dentro.includes('<grace')) {
      if (!dentro.includes('<chord')) {
        inicio = ahora
        ahora += dura
      }
      const paso = /<step>\s*(\w)/.exec(dentro)?.[1]
      if (paso) notas[(numero(dentro, 'staff') || 1) - 1]?.push({ altura: 12 * (numero(dentro, 'octave') + 1) + SEMITONOS[paso]! + numero(dentro, 'alter'), desde: inicio, hasta: inicio + dura })
    }
  }
  return notas
}

function mirar(musica: string, pentagramas: number): Pentagrama[] {
  const claves: string[] = []
  const compases = musica.split('<measure').map((c) => leerCompas(c, pentagramas, claves))
  return Array.from({ length: pentagramas }, (_, i) => {
    // Lo que suena cada vez que empieza una nota: una voz puede moverse mientras la otra sostiene.
    const momentos = compases.flatMap((c) => [...new Set(c[i]!.map((n) => n.desde))].map((t) => [...new Set(c[i]!.filter((n) => n.desde === t || (n.desde < t && n.hasta > t)).map((n) => n.altura))]))
    const con = (cuantas: number) => (momentos.length ? momentos.filter((m) => m.length >= cuantas).length / momentos.length : 0)
    return {
      clave: claves[i] ?? 'G2',
      compartido: con(2) >= COMPARTIDO,
      sedivide: con(2) > 0,
      lleno: con(3) > LLENO,
      arriba: media(momentos.map((m) => Math.max(...m))),
      abajo: media(momentos.map((m) => Math.min(...m))),
      todas: media(momentos.flat()),
    }
  })
}

/** Lo que se sabe de una voz sin nombre. `media` es la altura promedio, como está escrita. */
export interface Pista { clave: string; media: number }

/** Reparte las voces como en las formaciones habituales de coro: la clave dice si es de hombre, y el orden y la altura, cuál es. */
export function deducir(pistas: Pista[]): Cuerda[] {
  const de = new Map<Pista, Cuerda>()
  const poner = (quienes: Pista[], ...cuerdas: Cuerda[]) => quienes.forEach((p, i) => de.set(p, cuerdas[Math.min(i, cuerdas.length - 1)]!))
  const graves = pistas.filter((p) => p.clave.startsWith('F'))
  const conOctava = pistas.filter((p) => p.clave === 'C4' || (p.clave.startsWith('G') && p.clave.endsWith('-8')))
  let agudas = pistas.filter((p) => !graves.includes(p) && !conOctava.includes(p))
  let tenores = conOctava

  const [primera, segunda] = graves
  if (!tenores.length && agudas.length === 2 && agudas[1]!.media >= 68 && graves.length === 2 && primera!.media < 56 && primera!.media - segunda!.media < 8) {
    // Dos graves juntos no son tenor y bajo: es un coro de hombres, con los tenores en clave de sol común.
    tenores = agudas
    agudas = []
  } else if (!tenores.length && graves.length) {
    // Un tenor escrito en clave de sol común se lee una octava arriba: queda más agudo que la contralto.
    const saltos = agudas.map((p, i) => (i ? p.media - agudas[i - 1]!.media : -Infinity))
    const mayor = saltos.indexOf(Math.max(...saltos))
    const desde = saltos[mayor]! >= 2 ? mayor : agudas.length > 2 && saltos.at(-1)! >= -1 ? agudas.length - 1 : agudas.length
    tenores = agudas.slice(desde)
    agudas = agudas.slice(0, desde)
  }

  poner(tenores, 'Tenor')
  if (graves.length === 1) poner(graves, !tenores.length && graves[0]!.media >= 55 ? 'Barítono' : 'Bajo')
  else if (graves.length && tenores.length) {
    const parejos = graves.length === 2 && graves[0]!.media - graves[1]!.media < 3
    poner(graves, ...(tenores.length > 1 || parejos ? ['Bajo' as const] : ['Barítono' as const, 'Bajo' as const]))
  } else if (graves.length === 2) {
    const [a, b] = graves as [Pista, Pista]
    if (agudas.length || a.media >= 55) poner(graves, 'Tenor', 'Bajo')
    else poner(graves, ...(a.media - b.media < 3 ? ['Bajo' as const] : ['Barítono' as const, 'Bajo' as const]))
  } else if (graves.length === 3) poner(graves, 'Tenor', 'Barítono', 'Bajo')
  else graves.forEach((p, i) => de.set(p, i < graves.length / 2 ? 'Tenor' : 'Bajo'))

  const [a, b, c] = agudas.map((p) => p.media)
  if (agudas.length === 1) poner(agudas, a! < 62 ? 'Contralto' : 'Soprano')
  else if (agudas.length === 2) poner(agudas, 'Soprano', Math.abs(a! - b!) < 2 ? 'Soprano' : 'Contralto')
  else if (agudas.length === 3) poner(agudas, 'Soprano', a! - b! <= b! - c! ? 'Soprano' : 'Contralto', 'Contralto')
  else agudas.forEach((p, i) => de.set(p, i < agudas.length / 2 ? 'Soprano' : 'Contralto'))
  return pistas.map((p) => de.get(p)!)
}

/** Agrega el número si hay más de una igual. Si la partitura ya los trae, se respetan. */
export function numerar(voces: Escrita[]): string[] {
  return voces.map(({ cuerda, numero }, i) => {
    const iguales = voces.filter((v) => v.cuerda === cuerda)
    const escritos = new Set(iguales.map((v) => v.numero))
    if (iguales.length === 1) return numero ? `${cuerda} ${numero}` : cuerda
    return `${cuerda} ${escritos.size === iguales.length && !escritos.has(undefined) ? numero : iguales.indexOf(voces[i]!) + 1}`
  })
}

/** “Soprano y contralto”, “Tenor 1 y 2”. */
export function juntarNombres(nombres: string[]): string {
  const dichos = nombres.map((nombre, i) => {
    const [cuerda, n] = nombre.split(' ')
    if (n && nombres[i - 1]?.split(' ')[0] === cuerda) return n
    return i ? nombre.toLowerCase() : nombre
  })
  return dichos.length > 1 ? `${dichos.slice(0, -1).join(', ')} y ${dichos.at(-1)}` : dichos[0]!
}

interface Lugar extends Pick<Voz, 'pentagrama' | 'lugar' | 'sedivide'> { parte: ParteEscrita; pista: Pista; escrita?: Escrita }

/** Todas las voces cantadas de una partitura, en orden, con su nombre. */
export function leerCoro(partes: ParteEscrita[]): Voz[] {
  const hayLetra = partes.some((p) => p.musica.includes('<lyric'))
  const escritas = new Map(partes.map((p) => [p, reconocer(p.leido)]))
  const esCantada = (p: ParteEscrita) => {
    const nombre = simplificar(p.leido).trim()
    return !!escritas.get(p) || DE_VOZ.test(nombre) || (hayLetra && p.pentagramas === 1 && SIN_NOMBRE.test(nombre))
  }
  let cantadas = partes.filter(esCantada)
  // Un coro escrito en dos pentagramas puede figurar como un piano: lo delatan la letra y que no tenga acordes llenos.
  if (!cantadas.length) {
    cantadas = partes.filter((p) => p.pentagramas === 2 && p.musica.includes('<lyric') && DE_TECLADO.test(simplificar(p.leido).trim()) && !mirar(p.musica, 2).some((v) => v.lleno)).slice(0, 1)
  }

  const lugares = cantadas.flatMap((parte): Lugar[] => {
    const nombres = escritas.get(parte)
    const vistos = mirar(parte.musica, parte.pentagramas)
    const porPentagrama = nombres && (nombres.length === parte.pentagramas ? 1 : nombres.length === 2 * parte.pentagramas ? 2 : 0)
    let i = 0
    return vistos.flatMap((v, n) => {
      const pentagrama = parte.pentagramas > 1 ? n + 1 : undefined
      const compartido = porPentagrama ? porPentagrama === 2 : v.compartido
      const lugar = (cual: Voz['lugar'], media: number): Lugar => ({ parte, pentagrama, lugar: cual, pista: { clave: v.clave, media }, escrita: porPentagrama ? nombres[i++] : undefined, ...(!cual && v.sedivide && { sedivide: true }) })
      return compartido ? [lugar('arriba', v.arriba), lugar('abajo', v.abajo)] : [lugar(undefined, v.todas)]
    })
  })

  const deducidas = lugares.length > 1 && lugares.some((l) => !l.escrita) ? deducir(lugares.map((l) => l.pista)) : []
  const quienes = lugares.map((l, i): Escrita | undefined => l.escrita ?? (deducidas[i] && { cuerda: deducidas[i]! }))
  const nombres = numerar(quienes.filter((q) => !!q))
  return lugares.map(({ parte, pentagrama, lugar, escrita, sedivide }, i) => ({
    parte: parte.id, pentagrama, lugar, sedivide, cuerda: quienes[i]?.cuerda, nombre: quienes[i] ? nombres.shift()! : 'Voz', deducida: !escrita && !!quienes[i],
  }))
}

/** Para ver de quién es cada pentagrama en los renglones que siguen: “T. 1”. */
export const abreviar = ({ cuerda, nombre }: Pick<Voz, 'cuerda' | 'nombre'>) => {
  const corto = { Soprano: 'S.', Mezzosoprano: 'Mz.', Contralto: 'C.', Tenor: 'T.', Barítono: 'Bar.', Bajo: 'B.' }
  return cuerda ? `${corto[cuerda]}${nombre.slice(cuerda.length)}` : ''
}
