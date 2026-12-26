import type { Lectura, MiParte } from './datos'
import { estaOculto, leerPartes, verComo } from './partes'

/** Lee una partitura digital como sonido: qué notas suenan, cuándo, y qué compás se escucha en cada momento. */

export interface Sonido {
  parte: string
  /** El pentagrama de esa parte, contado desde 1. */
  pentagrama: number
  /** Como en MIDI: 60 es el Do central. */
  altura: number
  /** Como está escrita: La♭ y Sol♯ suenan igual. */
  nombre: string
  /** En segundos, a la velocidad escrita. */
  inicio: number
  duracion: number
  /** Las notas escritas que la forman, por su identificador. Son varias si están ligadas. */
  notas: string[]
}

export interface Pasada {
  compas: string
  inicio: number
  duracion: number
  /** Cuánto dura un golpe del metrónomo al empezar el compás, y cuántos lleva un compás entero. */
  golpe: number
  golpes: number
  /** Los golpes que pasaron antes de que empiece, si el compás está incompleto. */
  faltan: number
}

/** Un golpe del metrónomo. El fuerte es el primero del compás. */
export interface Pulso { inicio: number; fuerte: boolean }

export interface Musica {
  sonidos: Sonido[]
  /** Los compases en el orden en que se tocan, con las repeticiones. */
  recorrido: Pasada[]
  pulsos: Pulso[]
  /** Negras por minuto con las que empieza. */
  pulso: number
  duracion: number
}

/** Una conversión no lee la velocidad: empieza en una cómoda para estudiar. */
const PULSO = 80
const SEMITONOS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const NOMBRES: Record<string, string> = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' }
export const NOTAS = ['Do', 'Do♯', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si']
const FIGURAS: Record<string, number> = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25 }
const CASI = 0.01

const hijo = (e: Element | undefined, etiqueta: string) => e && [...e.children].find((h) => h.tagName === etiqueta)
const texto = (e: Element | undefined, ...ruta: string[]) => ruta.reduce(hijo, e)?.textContent?.trim()
const numero = (e: Element | undefined, ...ruta: string[]) => Number(texto(e, ...ruta) ?? 0) || 0

/** Una nota dentro de su compás. Los tiempos son en negras. */
interface Nota { id: string; pentagrama: number; altura: number; nombre: string; inicio: number; duracion: number; viene: boolean; sigue: boolean }

/** Cuántas negras lleva un compás entero y cada golpe. */
interface Cifra { largo: number; golpe: number }

interface Leido { cifra?: Cifra; notas: Nota[]; largo: number; tempos: { inicio: number; pulso: number }[] }

interface Signos {
  abre?: boolean
  /** Cuántas veces se toca lo que termina acá. */
  cierra?: number
  /** En qué vueltas se toca, y dónde empieza la casilla. */
  casilla?: { vueltas: number[]; desde: number }
  finDeCasilla?: boolean
  segno?: boolean
  coda?: boolean
  aCoda?: boolean
  fine?: boolean
  salta?: 'principio' | 'segno'
}

function leerTempo(direccion: Element): number {
  const escrito = Number(hijo(direccion, 'sound')?.getAttribute('tempo') ?? direccion.getAttribute('tempo'))
  if (escrito > 0) return escrito
  const metronomo = direccion.querySelector('metronome')
  if (!metronomo) return 0
  const puntos = [...metronomo.children].filter((h) => h.tagName === 'beat-unit-dot').length
  return numero(metronomo, 'per-minute') * (FIGURAS[texto(metronomo, 'beat-unit') ?? ''] ?? 1) * (2 - 0.5 ** puntos)
}

function leerCifra(time: Element): Cifra | undefined {
  const valores = (etiqueta: string) => [...time.children].filter((h) => h.tagName === etiqueta).map((h) => (h.textContent ?? '').split('+').reduce((a, n) => a + (Number(n) || 0), 0))
  const [golpes, figuras] = [valores('beats'), valores('beat-type')]
  const largo = golpes.reduce((a, n, i) => a + (figuras[i] ? (n * 4) / figuras[i]! : 0), 0)
  if (!largo) return undefined
  // En 6/8, 9/8 y 12/8 se marca de a tres corcheas.
  const compuesto = golpes.length === 1 && figuras[0]! >= 8 && golpes[0]! > 3 && golpes[0]! % 3 === 0
  return { largo, golpe: (4 / figuras[0]!) * (compuesto ? 3 : 1) }
}

function leerParte(parte: Element): Leido[] {
  let divisiones = 1
  let traslado = 0
  let cifra: Cifra | undefined
  return [...parte.children].filter((h) => h.tagName === 'measure').map((compas) => {
    const leido: Leido = { notas: [], largo: 0, tempos: [] }
    let ahora = 0
    let anterior = 0
    for (const e of compas.children) {
      const duracion = numero(e, 'duration') / divisiones
      if (e.tagName === 'attributes') {
        divisiones = numero(e, 'divisions') || divisiones
        const t = hijo(e, 'transpose')
        if (t) traslado = numero(t, 'chromatic') + 12 * numero(t, 'octave-change')
        const c = hijo(e, 'time')
        if (c) cifra = leerCifra(c)
      } else if (e.tagName === 'direction' || e.tagName === 'sound') {
        const pulso = leerTempo(e)
        if (pulso) leido.tempos.push({ inicio: ahora, pulso })
      } else if (e.tagName === 'backup') ahora = Math.max(0, ahora - duracion)
      else if (e.tagName === 'forward') ahora += duracion
      else if (e.tagName === 'note' && !hijo(e, 'grace')) {
        const inicio = hijo(e, 'chord') ? anterior : ahora
        const tono = hijo(e, 'pitch')
        if (tono && duracion) {
          const ligadas = [...e.children].filter((h) => h.tagName === 'tie').map((h) => h.getAttribute('type'))
          const paso = texto(tono, 'step') ?? 'C'
          const alteracion = Math.round(numero(tono, 'alter'))
          const altura = 12 * (numero(tono, 'octave') + 1) + SEMITONOS[paso]! + alteracion + traslado
          // Un instrumento que traspone suena distinto de lo que dice.
          const nombre = traslado % 12 ? NOTAS[altura % 12]! : NOMBRES[paso] + (alteracion < 0 ? '♭' : '♯').repeat(Math.abs(alteracion))
          leido.notas.push({ id: e.getAttribute('id') ?? '', pentagrama: numero(e, 'staff') || 1, altura, nombre, inicio, duracion, viene: ligadas.includes('stop'), sigue: ligadas.includes('start') })
        }
        anterior = inicio
        ahora = Math.max(ahora, inicio + duracion)
      }
      leido.largo = Math.max(leido.largo, ahora)
    }
    leido.cifra = cifra
    return leido
  })
}

function leerSignos(partes: Element[]): Signos[] {
  const signos: Signos[] = []
  for (const parte of partes) {
    let casilla: Signos['casilla']
    ;[...parte.children].filter((h) => h.tagName === 'measure').forEach((compas, i) => {
      const s = (signos[i] ??= {})
      for (const barra of compas.querySelectorAll('barline')) {
        const repite = hijo(barra, 'repeat')
        if (repite?.getAttribute('direction') === 'forward') s.abre = true
        if (repite?.getAttribute('direction') === 'backward') s.cierra = Math.max(2, Number(repite.getAttribute('times')) || 2)
        const final = hijo(barra, 'ending')
        if (final?.getAttribute('type') === 'start') casilla = { vueltas: (final.getAttribute('number') ?? '1').split(/\D+/).filter(Boolean).map(Number), desde: i }
        else if (final) s.finDeCasilla = true
      }
      if (casilla) s.casilla = casilla
      if (s.finDeCasilla) casilla = undefined
      for (const sonido of compas.querySelectorAll('sound')) {
        const tiene = (a: string) => sonido.hasAttribute(a) && sonido.getAttribute(a) !== 'no'
        if (tiene('segno')) s.segno = true
        if (tiene('coda')) s.coda = true
        if (tiene('tocoda')) s.aCoda = true
        if (tiene('fine')) s.fine = true
        if (tiene('dacapo')) s.salta = 'principio'
        if (tiene('dalsegno')) s.salta = 'segno'
      }
    })
  }
  return signos
}

/** En qué orden se tocan los compases: repeticiones, casillas, y D.C. o D.S. con Fine o Coda. */
export function recorrer(signos: Signos[]): number[] {
  const orden: number[] = []
  const coda = signos.findIndex((s) => s.coda)
  let inicio = 0
  let vuelta = 1
  let saltado = false
  for (let i = 0; i < signos.length && orden.length < signos.length * 10;) {
    const s = signos[i]!
    if (s.abre && inicio !== i) [inicio, vuelta] = [i, 1]
    if (s.casilla) {
      let despues = i
      while (signos[despues]?.casilla === s.casilla) despues++
      // Después de un D.C. no se repite: va derecho a la última casilla.
      if (saltado ? signos[despues]?.casilla : !s.casilla.vueltas.includes(vuelta)) {
        i = despues
        continue
      }
    }
    orden.push(i)
    if (saltado && s.fine) break
    if (saltado && s.aCoda && coda > i) {
      i = coda
      continue
    }
    if (s.cierra && !saltado && vuelta < s.cierra) {
      vuelta++
      i = inicio
      continue
    }
    if (s.cierra || s.finDeCasilla) [inicio, vuelta] = [i + 1, 1]
    if (s.salta && !saltado) {
      saltado = true
      i = s.salta === 'segno' ? Math.max(0, signos.findIndex((x) => x.segno)) : 0
      continue
    }
    i++
  }
  return orden
}

/** Cómo se cuenta cada compás. Un comienzo incompleto, o el que completa al anterior, sigue la cuenta hasta el compás siguiente. */
function contarGolpes(compases: { largo: number; cifra?: Cifra }[]) {
  let previo = 0
  return compases.map(({ largo, cifra }, i) => {
    const entero = cifra?.largo ?? largo
    const corto = largo > 0 && largo < entero - CASI
    const completa = previo > 0 && Math.abs(previo + largo - entero) < CASI
    const faltan = corto && (i === 0 || completa) ? entero - largo : 0
    previo = corto && !faltan ? largo : 0
    return { golpe: cifra?.golpe ?? 1, entero, faltan }
  })
}

/** `ocultos` son números de compás, contados desde 1: lo que no se ve, no suena. */
export function leerMusica(doc: Document, ocultos: (compas: number) => boolean = () => false): Musica {
  const partes = [...doc.documentElement.children].filter((h) => h.tagName === 'part')
  const leidas = partes.map((p) => ({ id: p.getAttribute('id') ?? '', compases: leerParte(p) }))
  const ids = partes[0] ? [...partes[0].children].filter((h) => h.tagName === 'measure').map((m) => m.getAttribute('id') ?? '') : []

  const compases = Array.from({ length: Math.max(0, ...leidas.map((p) => p.compases.length)) }, (_, i) => ({
    largo: Math.max(...leidas.map((p) => p.compases[i]?.largo ?? 0)),
    cifra: leidas.find((p) => p.compases[i]?.cifra)?.compases[i]!.cifra,
  }))
  const cuentas = contarGolpes(compases)

  const pasadas: Pasada[] = []
  const pulsos: Pulso[] = []
  const tempos: { inicio: number; pulso: number }[] = []
  const sonidos: Sonido[] = []
  const abiertas = new Map<string, Sonido>()
  let ahora = 0
  for (const i of recorrer(leerSignos(partes))) {
    if (ocultos(i + 1)) continue
    const { largo } = compases[i]!
    const { golpe, entero, faltan } = cuentas[i]!
    pasadas.push({ compas: ids[i] ?? '', inicio: ahora, duracion: largo, golpe, golpes: Math.max(1, Math.round(entero / golpe)), faltan: faltan / golpe })
    for (let k = 0; k * golpe - faltan < largo - CASI; k++) {
      if (k * golpe - faltan > -CASI) pulsos.push({ inicio: ahora + k * golpe - faltan, fuerte: k === 0 })
    }
    for (const { id, compases } of leidas) {
      const leido = compases[i]
      for (const t of leido?.tempos ?? []) tempos.push({ inicio: ahora + t.inicio, pulso: t.pulso })
      for (const n of leido?.notas ?? []) {
        const clave = `${id} ${n.altura}`
        const inicio = ahora + n.inicio
        let sonido = n.viene ? abiertas.get(clave) : undefined
        if (sonido && Math.abs(sonido.inicio + sonido.duracion - inicio) < CASI) {
          sonido.duracion += n.duracion
          sonido.notas.push(n.id)
        } else sonidos.push((sonido = { parte: id, pentagrama: n.pentagrama, altura: n.altura, nombre: n.nombre, inicio, duracion: n.duracion, notas: [n.id] }))
        if (n.sigue) abiertas.set(clave, sonido)
        else abiertas.delete(clave)
      }
    }
    ahora += largo
  }

  tempos.sort((a, b) => a.inicio - b.inicio)
  const pulso = tempos[0]?.pulso ?? PULSO
  if (!tempos[0] || tempos[0].inicio > 0) tempos.unshift({ inicio: 0, pulso })
  const cortes = tempos.map((t) => ({ ...t, segundos: 0 }))
  cortes.forEach((c, i) => {
    const previo = cortes[i - 1]
    if (previo) c.segundos = previo.segundos + ((c.inicio - previo.inicio) * 60) / previo.pulso
  })
  const enSegundos = (negras: number) => {
    const c = cortes.findLast((x) => x.inicio <= negras + CASI) ?? cortes[0]!
    return c.segundos + ((negras - c.inicio) * 60) / c.pulso
  }
  const pasar = <T extends { inicio: number; duracion: number }>(x: T): T => {
    const inicio = enSegundos(x.inicio)
    return { ...x, inicio, duracion: enSegundos(x.inicio + x.duracion) - inicio }
  }
  return {
    sonidos: sonidos.map(pasar).sort((a, b) => a.inicio - b.inicio),
    recorrido: pasadas.map((p) => ({ ...pasar(p), golpe: enSegundos(p.inicio + p.golpe) - enSegundos(p.inicio) })),
    pulsos: pulsos.map(({ inicio, fuerte }) => ({ inicio: enSegundos(inicio), fuerte })),
    pulso,
    duracion: enSegundos(ahora),
  }
}

/** La obra como se escucha: en el tono elegido y sin los compases ocultos. Una parte oculta también suena. */
export function leerComoSuena(musicxml: string, { semitonos, partes, ocultos }: Pick<Lectura, 'semitonos' | 'partes' | 'ocultos'>): Musica {
  const todas = Object.fromEntries(leerPartes(musicxml).map((p) => [p.id, { semitonos: partes?.[p.id]?.semitonos ?? 0, oculta: false }]))
  const doc = new DOMParser().parseFromString(verComo(musicxml, semitonos, todas), 'application/xml')
  return leerMusica(doc, (n) => estaOculto(n, ocultos))
}

const esSuyo = ({ id, pentagrama }: MiParte) => (s: Sonido) => s.parte === id && (!pentagrama || s.pentagrama === pentagrama)

/** Con qué entra una voz desde un compás: su primera nota, y todo lo que suena en ese momento, de abajo hacia arriba. */
export function buscarEntrada({ sonidos, recorrido }: Musica, mia: MiParte, compas: string): { nota: Sonido; acorde: Sonido[] } | undefined {
  const desde = recorrido.find((p) => p.compas === compas)?.inicio ?? 0
  const suyos = sonidos.filter(esSuyo(mia))
  const primera = suyos.find((s) => s.inicio >= desde - CASI)
  if (!primera) return undefined
  const juntas = suyos.filter((s) => Math.abs(s.inicio - primera.inicio) < CASI)
  const nota = juntas.reduce((a, b) => (!!mia.abajo === b.altura < a.altura ? b : a))
  const acorde = sonidos.filter((s) => s.inicio < nota.inicio + CASI && s.inicio + s.duracion > nota.inicio + CASI).sort((a, b) => a.altura - b.altura)
  return { nota, acorde }
}

export interface SonidoPropio extends Sonido { compas: string }

/** Lo que canta, en orden y como suena. Si hay otra voz en el mismo pentagrama, solo la suya: la de arriba o la de abajo. */
export function seguirVoz({ sonidos, recorrido }: Musica, mia: MiParte): SonidoPropio[] {
  const { abajo, octavaAbajo } = mia
  const propios: SonidoPropio[] = []
  const parte = sonidos.filter(esSuyo(mia))
  let suenan: Sonido[] = []
  let en = 0
  for (const [i, s] of parte.entries()) {
    suenan = suenan.filter((o) => o.inicio + o.duracion > s.inicio + CASI)
    const juntas = [...suenan]
    for (let k = i + 1; parte[k] && parte[k]!.inicio < s.inicio + CASI; k++) juntas.push(parte[k]!)
    // En un unísono las dos voces cantan lo mismo: se cuenta una.
    const esDeOtra = juntas.some((o) => (abajo ? o.altura < s.altura : o.altura > s.altura)) || suenan.some((o) => o.altura === s.altura)
    suenan.push(s)
    if (esDeOtra) continue
    while (recorrido[en + 1] && recorrido[en + 1]!.inicio <= s.inicio + CASI) en++
    propios.push({ ...s, altura: s.altura - (octavaAbajo ? 12 : 0), compas: recorrido[en]!.compas })
  }
  return propios
}
