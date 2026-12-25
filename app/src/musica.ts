/** Lee una partitura digital como sonido: qué notas suenan, cuándo, y qué compás se escucha en cada momento. */

export interface Sonido {
  parte: string
  /** Como en MIDI: 60 es el Do central. */
  altura: number
  /** En segundos, a la velocidad escrita. */
  inicio: number
  duracion: number
}

export interface Pasada { compas: string; inicio: number; duracion: number }

export interface Musica {
  sonidos: Sonido[]
  /** Los compases en el orden en que se tocan, con las repeticiones. */
  recorrido: Pasada[]
  /** Negras por minuto con las que empieza. */
  pulso: number
  duracion: number
}

/** Una conversión no lee la velocidad: empieza en una cómoda para estudiar. */
const PULSO = 80
const SEMITONOS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const FIGURAS: Record<string, number> = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25 }
const CASI = 0.01

const hijo = (e: Element | undefined, etiqueta: string) => e && [...e.children].find((h) => h.tagName === etiqueta)
const texto = (e: Element | undefined, ...ruta: string[]) => ruta.reduce(hijo, e)?.textContent?.trim()
const numero = (e: Element | undefined, ...ruta: string[]) => Number(texto(e, ...ruta) ?? 0) || 0

/** Una nota dentro de su compás. Los tiempos son en negras. */
interface Nota { altura: number; inicio: number; duracion: number; viene: boolean; sigue: boolean }

interface Leido { notas: Nota[]; largo: number; tempos: { inicio: number; pulso: number }[] }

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

function leerParte(parte: Element): Leido[] {
  let divisiones = 1
  let traslado = 0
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
          const altura = 12 * (numero(tono, 'octave') + 1) + SEMITONOS[texto(tono, 'step') ?? 'C']! + Math.round(numero(tono, 'alter')) + traslado
          leido.notas.push({ altura, inicio, duracion, viene: ligadas.includes('stop'), sigue: ligadas.includes('start') })
        }
        anterior = inicio
        ahora = Math.max(ahora, inicio + duracion)
      }
      leido.largo = Math.max(leido.largo, ahora)
    }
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

/** `ocultos` son números de compás, contados desde 1: lo que no se ve, no suena. */
export function leerMusica(doc: Document, ocultos: (compas: number) => boolean = () => false): Musica {
  const partes = [...doc.documentElement.children].filter((h) => h.tagName === 'part')
  const leidas = partes.map((p) => ({ id: p.getAttribute('id') ?? '', compases: leerParte(p) }))
  const ids = partes[0] ? [...partes[0].children].filter((h) => h.tagName === 'measure').map((m) => m.getAttribute('id') ?? '') : []

  const pasadas: Pasada[] = []
  const tempos: { inicio: number; pulso: number }[] = []
  const sonidos: Sonido[] = []
  const abiertas = new Map<string, Sonido>()
  let ahora = 0
  for (const i of recorrer(leerSignos(partes))) {
    if (ocultos(i + 1)) continue
    const largo = Math.max(...leidas.map((p) => p.compases[i]?.largo ?? 0))
    pasadas.push({ compas: ids[i] ?? '', inicio: ahora, duracion: largo })
    for (const { id, compases } of leidas) {
      const leido = compases[i]
      for (const t of leido?.tempos ?? []) tempos.push({ inicio: ahora + t.inicio, pulso: t.pulso })
      for (const n of leido?.notas ?? []) {
        const clave = `${id} ${n.altura}`
        const inicio = ahora + n.inicio
        let sonido = n.viene ? abiertas.get(clave) : undefined
        if (sonido && Math.abs(sonido.inicio + sonido.duracion - inicio) < CASI) sonido.duracion += n.duracion
        else sonidos.push((sonido = { parte: id, altura: n.altura, inicio, duracion: n.duracion }))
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
  return { sonidos: sonidos.map(pasar).sort((a, b) => a.inicio - b.inicio), recorrido: pasadas.map(pasar), pulso, duracion: enSegundos(ahora) }
}
