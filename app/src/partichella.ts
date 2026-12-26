import { acordarAlteraciones, agregar, divisiones, hijo, hijos, insertar, numero, poner, quitarHijos, texto } from './corregir'
import type { Marca } from './datos'
import { ES_PARTICHELLA, type Parte } from './partes'
import type { Voz } from './voces'

/** Saca de una partitura digital la parte de una sola voz, para leerla, corregirla o imprimirla aparte. */

export interface Opciones {
  titulo: string
  /** Los acordes escritos arriba, aunque estén en otra parte. */
  conAcordes: boolean
  /** Si su voz no trae la letra, la toma de otra donde canta con el mismo ritmo. */
  conLetraAjena: boolean
}

export interface Partichella {
  musicxml: string
  /** Compases, contados desde 1, donde canta y la letra de los demás no coincide con su ritmo: hay que ponerla a mano. */
  sinLetra: number[]
}

const CASI = 0.001

/** Notas simultáneas de una misma línea. Los tiempos son en divisiones. */
interface Grupo { notas: Element[]; voz: string; inicio: number; fin: number; adornos: Element[] }
interface Suelto { e: Element; cuando: number }
interface Compas { grupos: Grupo[]; sueltos: Suelto[]; largo: number }

const esSilencio = (g: Grupo) => !!hijo(g.notas[0]!, 'rest')
const tieneLetra = (g: Grupo) => g.notas.some((n) => hijo(n, 'lyric'))
const enPentagrama = (e: Element, pentagrama?: number) => !pentagrama || (Number(texto(e, 'staff')) || 1) === pentagrama

function leerCompas(compas: Element, pentagrama?: number): Compas {
  const grupos: Grupo[] = []
  const sueltos: Suelto[] = []
  let [ahora, largo] = [0, 0]
  let adornos: Element[] = []
  let ultimo: Grupo | undefined
  for (const e of compas.children) {
    const dura = numero(e, 'duration')
    if (e.tagName === 'backup') ahora -= dura
    else if (e.tagName === 'forward') ahora += dura
    else if (e.tagName !== 'note') sueltos.push({ e, cuando: ahora })
    else if (hijo(e, 'grace')) {
      if (enPentagrama(e, pentagrama)) adornos.push(e)
    } else if (hijo(e, 'chord')) {
      if (enPentagrama(e, pentagrama)) ultimo?.notas.push(e)
    } else {
      ultimo = { notas: [e], voz: texto(e, 'voice') ?? '1', inicio: ahora, fin: ahora + dura, adornos }
      if (enPentagrama(e, pentagrama)) {
        grupos.push(ultimo)
        adornos = []
      }
      ahora += dura
    }
    largo = Math.max(largo, ahora)
  }
  return { grupos, sueltos, largo }
}

const ESCALA = 'CDEFGAB'
/** El lugar en el pentagrama: alcanza para saber cuál está arriba. */
const lugar = (n: Element) => 7 * numero(n, 'pitch', 'octave') + ESCALA.indexOf(texto(n, 'pitch', 'step') ?? 'C') + numero(n, 'pitch', 'alter') / 10
function agruparPor<T>(cosas: T[], clave: (t: T) => string): Map<string, T[]> {
  const grupos = new Map<string, T[]>()
  for (const c of cosas) grupos.set(clave(c), [...(grupos.get(clave(c)) ?? []), c])
  return grupos
}
const promedio = (ns: number[]) => ns.reduce((a, b) => a + b, 0) / ns.length

/** Las líneas de un pentagrama, de arriba hacia abajo. Lo dicen las plicas; si no, la altura. */
function ordenarLineas(grupos: Grupo[]): Grupo[][] {
  const porVoz = agruparPor(grupos, (g) => g.voz)
  const lineas = [...porVoz].sort(([a], [b]) => Number(a) - Number(b)).map(([, gs]) => {
    const conNota = gs.filter((g) => !esSilencio(g))
    const plicas = conNota.map((g) => ({ up: 1, down: -1 })[texto(g.notas[0], 'stem') ?? ''] ?? 0)
    return { gs, plica: plicas.length ? Math.sign(promedio(plicas)) : 0, altura: conNota.length ? promedio(conNota.flatMap((g) => g.notas.map(lugar))) : undefined }
  })
  return lineas.sort((a, b) => (a.plica * b.plica < 0 ? b.plica - a.plica : a.altura === undefined || b.altura === undefined ? 0 : b.altura - a.altura)).map((l) => l.gs)
}

/** La nota que le toca, con lo que estaba escrito una sola vez para todas. */
function elegirNota({ notas }: Grupo, arriba: boolean): Element {
  const suya = notas.reduce((a, b) => (arriba === lugar(b) > lugar(a) ? b : a))
  for (const otra of notas) {
    if (otra === suya) continue
    for (const que of ['beam', 'lyric']) if (!hijo(suya, que)) hijos(otra, que).forEach((e) => insertar(suya, e))
    for (const e of hijos(otra, 'notations').flatMap((n) => [...n.children])) {
      const tipo = e.getAttribute('type')
      // Una ligadura de prolongación es de esa altura; un arpegio, del acorde.
      if (['tied', 'arpeggiate', 'non-arpeggiate'].includes(e.tagName)) continue
      const propias = hijo(suya, 'notations') ?? poner(suya, 'notations')
      if (![...propias.children].some((p) => p.tagName === e.tagName && p.getAttribute('type') === tipo)) propias.append(e)
    }
  }
  for (const n of hijos(suya, 'notations')) if (!n.children.length) n.remove()
  quitarHijos(suya, 'chord', 'stem')
  hijo(suya, 'rest')?.replaceChildren() // Ya no hace falta correrlo para que entre la otra voz.
  return suya
}

/** De dos voces en un pentagrama, se queda con una. Donde hay una sola escrita, la cantan las dos. */
function elegirLinea(compas: Compas, arriba: boolean): Compas {
  const lineas = ordenarLineas(compas.grupos)
  if (!arriba) lineas.reverse()
  const [propia = [], ...otras] = lineas
  const elegidos = [...propia]
  for (const g of otras.flat()) if (elegidos.every((x) => g.fin <= x.inicio + CASI || g.inicio >= x.fin - CASI)) elegidos.push(g)
  return {
    ...compas,
    grupos: elegidos.sort((a, b) => a.inicio - b.inicio).map((g) => {
      const adornos = g.adornos.filter((a) => !hijo(a, 'chord'))
      adornos.forEach((a) => quitarHijos(a, 'stem'))
      return { ...g, voz: '1', adornos, notas: [elegirNota(g, arriba)] }
    }),
  }
}

/** Vuelve a escribir un compás. Lo que no cae con ninguna nota se pone al final, retrocediendo. */
function escribirCompas(compas: Element, { grupos, sueltos, largo }: Compas) {
  const mover = (que: 'backup' | 'forward', dura: number) => dura > CASI && agregar(agregar(compas, que), 'duration', Math.round(dura))
  const barras = sueltos.filter((s) => s.e.tagName === 'barline').map((s) => s.e)
  const otros = sueltos.filter((s) => s.e.tagName !== 'barline').sort((a, b) => a.cuando - b.cuando)
  const alPrincipio = (b: Element) => b.getAttribute('location') === 'left'
  compas.replaceChildren(...barras.filter(alPrincipio), ...otros.filter((s) => s.cuando < CASI).map((s) => s.e))
  if (!grupos.length) {
    const silencio = agregar(compas, 'note')
    agregar(silencio, 'rest').setAttribute('measure', 'yes')
    agregar(silencio, 'duration', Math.max(1, Math.round(largo)))
    agregar(silencio, 'voice', 1)
  }
  ;[...agruparPor(grupos, (g) => g.voz).values()].forEach((linea, i) => {
    if (i) mover('backup', largo)
    let ahora = 0
    for (const g of linea) {
      mover('forward', g.inicio - ahora)
      // Un cambio de clave no puede caer en medio de una nota: pasa a la que sigue.
      if (!i) for (const s of otros) if (!s.e.parentElement && (Math.abs(s.cuando - g.inicio) < CASI || (s.e.tagName === 'attributes' && s.cuando < g.inicio))) compas.append(s.e)
      compas.append(...g.adornos, ...g.notas)
      ahora = g.fin
    }
    mover('forward', largo - ahora)
  })
  for (const s of otros) {
    if (s.e.parentElement) continue
    mover('backup', largo - s.cuando)
    compas.append(s.e)
    mover('forward', largo - s.cuando)
  }
  compas.append(...barras.filter((b) => !alPrincipio(b)))
}

/** Lo que era de un pentagrama entre varios, como si fuera el único. */
function dejarUnPentagrama(e: Element, pentagrama: number): boolean {
  if (e.tagName === 'attributes') {
    quitarHijos(e, 'staves', 'part-symbol')
    for (const h of [...e.children]) {
      const suyo = h.getAttribute('number')
      if (suyo && Number(suyo) !== pentagrama) h.remove()
      else h.removeAttribute('number')
    }
    return e.children.length > 0
  }
  return !hijo(e, 'staff') || enPentagrama(e, pentagrama)
}

const DE_TODOS = 'rehearsal, segno, coda, metronome'
const AVISOS = ['tempo', 'dacapo', 'dalsegno', 'tocoda', 'fine', 'segno', 'coda']
const DE_TIEMPO = /^\W*(?:(?:molto|poco|un poco|sempre|pi[uùú]|meno)\s+)*(?:rit|rall|accel|string|allarg|a tempo|tempo|allegr|andant|adag|moderat|larg|lent|viva|prest|grave|mosso|fine\b|d\.?\s?[cs]\b|da capo|dal segno|al (?:coda|fine)|to coda|coda)/i

/** Una indicación que vale para todos aunque se escriba una sola vez, arriba de la primera parte. */
function esDeTodos(e: Element): boolean {
  const avisa = (s: Element | undefined) => AVISOS.some((a) => s?.hasAttribute(a))
  if (e.tagName === 'sound') return avisa(e)
  return e.tagName === 'direction' && (!!e.querySelector(DE_TODOS) || avisa(hijo(e, 'sound')) || [...e.querySelectorAll('words')].some((w) => DE_TIEMPO.test(w.textContent?.trim() ?? '')))
}

/** Lo mismo escrito en dos partes se reconoce por lo que dice. */
const loQueDice = (e: Element) => `${e.tagName} ${[...e.querySelectorAll('*')].filter((h) => !h.children.length && h.tagName !== 'staff' && h.tagName !== 'voice').map((h) => h.tagName + (h.textContent?.trim() ?? '')).join(' ')}`

/** Copia la letra de otra línea si cada sílaba cae donde empieza una nota suya. Si no, cantaría otra cosa. `todas`: además, cada nota suya tiene que llevar una. */
function tomarLetra(suyos: Grupo[], ajenos: Grupo[], proporcion: number, todas: boolean): boolean {
  const conLetra = ajenos.flatMap((g) => g.notas.flatMap((n) => (hijo(n, 'lyric') ? [{ n, inicio: g.inicio * proporcion }] : [])))
  if (!conLetra.length) return false
  const entradas = suyos.filter((g) => !esSilencio(g) && !hijos(g.notas[0]!, 'tie').some((t) => t.getAttribute('type') === 'stop'))
  const pares = conLetra.map(({ n, inicio }) => ({ n, suyo: entradas.find((g) => Math.abs(g.inicio - inicio) < CASI) }))
  if (pares.some((p) => !p.suyo) || (todas && (entradas.length < 2 || new Set(pares.map((p) => p.suyo)).size < entradas.length))) return false
  for (const { n, suyo } of pares) for (const l of hijos(n, 'lyric')) insertar(suyo!.notas[0]!, suyo!.notas[0]!.ownerDocument.importNode(l, true))
  return true
}

/** Al separar las voces, una ligadura puede haber quedado con una sola punta. */
function soltarLigaduras(grupos: Grupo[]) {
  const sacar = (n: Element, etiqueta: string, tipo: string) => [...n.querySelectorAll(etiqueta)].filter((e) => e.getAttribute('type') === tipo).forEach((e) => e.remove())
  const tiene = (n: Element | undefined, tipo: string) => !!n && [...n.querySelectorAll('tie, tied')].some((t) => t.getAttribute('type') === tipo)
  const abiertas = new Map<string, Element>()
  const notas = grupos.map((g) => g.notas[0]!)
  notas.forEach((n, i) => {
    const siguiente = notas[i + 1]
    if (tiene(n, 'start') && !(tiene(siguiente, 'stop') && lugar(siguiente!) === lugar(n))) ['tie', 'tied'].forEach((e) => sacar(n, e, 'start'))
    const antes = notas[i - 1]
    if (tiene(n, 'stop') && !(tiene(antes, 'start') && lugar(antes!) === lugar(n))) ['tie', 'tied'].forEach((e) => sacar(n, e, 'stop'))
    for (const s of [...n.querySelectorAll('slur')].sort((a, b) => Number(b.getAttribute('type') === 'stop') - Number(a.getAttribute('type') === 'stop'))) {
      const clave = s.getAttribute('number') ?? '1'
      if (s.getAttribute('type') === 'start') {
        abiertas.get(clave)?.remove()
        abiertas.set(clave, s)
      } else if (s.getAttribute('type') === 'stop' && !abiertas.delete(clave)) s.remove()
    }
  })
  for (const s of abiertas.values()) s.remove()
  for (const n of notas) for (const x of hijos(n, 'notations')) if (!x.children.length) x.remove()
}

function escribirCabecera(raiz: Element, voz: Voz, titulo: string) {
  const work = hijo(raiz, 'work') ?? raiz.insertBefore(raiz.ownerDocument.createElement('work'), raiz.firstElementChild)
  const escrito = hijo(work, 'work-title') ?? agregar(work, 'work-title')
  escrito.textContent = titulo
  const lista = hijo(raiz, 'part-list')!
  const datos = hijo(raiz, 'identification') ?? raiz.insertBefore(raiz.ownerDocument.createElement('identification'), hijo(raiz, 'defaults') ?? hijo(raiz, 'credit') ?? lista)
  const varios = hijo(datos, 'miscellaneous') ?? agregar(datos, 'miscellaneous')
  agregar(varios, 'miscellaneous-field', voz.nombre).setAttribute('name', ES_PARTICHELLA)
  quitarHijos(raiz, 'credit') // Los títulos sueltos de la primera hoja eran de la obra entera.
  for (const e of [...lista.children]) if (e.tagName !== 'score-part' || e.id !== voz.parte) e.remove()
  const parte = lista.firstElementChild!
  quitarHijos(parte, 'part-name-display', 'part-abbreviation', 'part-abbreviation-display')
  const nombre = hijo(parte, 'part-name') ?? parte.insertBefore(raiz.ownerDocument.createElement('part-name'), hijo(parte, 'group') ?? hijo(parte, 'score-instrument') ?? null)
  nombre.textContent = voz.nombre
  nombre.removeAttribute('print-object')
}

/** No toca la obra: devuelve otra partitura, en el tono original y con los mismos números de compás. */
export function sacarPartichella(musicxml: string, voz: Voz, { titulo, conAcordes, conLetraAjena }: Opciones): Partichella {
  const doc = new DOMParser().parseFromString(musicxml, 'application/xml')
  const raiz = doc.documentElement
  const partes = hijos(raiz, 'part')
  const mia = partes.find((p) => p.id === voz.parte)
  if (!mia || raiz.tagName !== 'score-partwise') throw new Error('No se encontró esa voz en la partitura.')
  const { pentagrama, lugar: cual } = voz
  const otras = partes.filter((p) => p !== mia)
  const compases = hijos(mia, 'measure')
  const de = (parte: Element, i: number) => hijos(parte, 'measure')[i]

  // La letra puede venir de otra parte cantada; primero se prueba con la más cercana.
  const conLetra = otras.filter((p) => p.querySelector('lyric')).sort((a, b) => Math.abs(partes.indexOf(a) - partes.indexOf(mia)) - Math.abs(partes.indexOf(b) - partes.indexOf(mia)))
  // En un coro en dos pentagramas, los matices suelen estar escritos una sola vez.
  const esMatiz = (e: Element) => !!e.querySelector('dynamics, wedge')
  const sinMatices = !!pentagrama && !hijos(mia, 'measure').some((c) => hijos(c, 'direction').some((d) => esMatiz(d) && enPentagrama(d, pentagrama)))
  const sinLetra: number[] = []
  const deLosAcordes = mia.querySelector('harmony') ? mia : otras.find((p) => p.querySelector('harmony'))
  const armados: { compas: Element; leido: Compas }[] = []
  /** Viene sosteniendo una sílaba propia: lo que cantan los demás en ese momento es otra cosa, salvo que coincidan nota por nota. */
  let sostiene = false

  compases.forEach((compas, i) => {
    const div = divisiones(compas)
    const entero = leerCompas(compas)
    let leido = pentagrama ? leerCompas(compas, pentagrama) : entero
    leido.largo = entero.largo
    const ajenos = pentagrama || cual ? leerCompas(compas).grupos.map((g) => ({ ...g, notas: g.notas.map((n) => n.cloneNode(true) as Element) })) : []
    if (cual) leido = elegirLinea(leido, cual === 'arriba')

    let sueltos = leido.sueltos.filter(({ e }) => e.tagName !== 'print' && (conAcordes || e.tagName !== 'harmony'))
    for (const { e } of sueltos) if (e.tagName === 'attributes') quitarHijos(e, 'measure-style')
    if (pentagrama) sueltos = sueltos.filter(({ e }) => (e.tagName !== 'attributes' && (esDeTodos(e) || (sinMatices && esMatiz(e)))) || dejarUnPentagrama(e, pentagrama))
    sueltos = sueltos.filter(({ e }) => e.tagName !== 'attributes' || e.children.length)

    const dichos = new Set(sueltos.map(({ e }) => loQueDice(e)))
    for (const otra of otras) {
      const suyo = de(otra, i)
      if (!suyo) continue
      const proporcion = div / divisiones(suyo)
      for (const { e, cuando } of leerCompas(suyo).sueltos) {
        const sirve = esDeTodos(e) || (conAcordes && e.tagName === 'harmony' && otra === deLosAcordes)
          || (e.tagName === 'barline' && !!e.querySelector('repeat, ending') && !sueltos.some((s) => s.e.tagName === 'barline' && s.e.getAttribute('location') === e.getAttribute('location') && s.e.querySelector('repeat, ending')))
        const dice = `${loQueDice(e)}${e.tagName === 'harmony' ? cuando : ''}`
        if (!sirve || dichos.has(dice)) continue
        dichos.add(dice)
        if (e.tagName === 'barline') sueltos = sueltos.filter((s) => s.e.tagName !== 'barline' || s.e.getAttribute('location') !== e.getAttribute('location'))
        const copia = e.cloneNode(true) as Element
        quitarHijos(copia, 'staff')
        sueltos.push({ e: copia, cuando: Math.min(cuando * proporcion, leido.largo) })
      }
    }
    if (pentagrama) for (const { e } of sueltos) quitarHijos(e, 'staff')
    leido.sueltos = sueltos

    const canta = leido.grupos.some((g) => !esSilencio(g))
    const venia = sostiene && !!leido.grupos[0] && !esSilencio(leido.grupos[0])
    if (canta && !leido.grupos.some(tieneLetra)) {
      const porVoz = (gs: Grupo[]) => [...agruparPor(gs, (g) => `${enPentagrama(g.notas[0]!, pentagrama) ? 0 : 1} ${g.voz}`)].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, suyos]) => suyos)
      // En la misma parte la letra es de las dos voces. Primero, la de su pentagrama.
      const lineas = porVoz(ajenos).map((l) => ({ l, proporcion: 1 }))
      if (conLetraAjena) for (const p of conLetra) if (de(p, i)) lineas.push(...porVoz(leerCompas(de(p, i)!).grupos).map((l) => ({ l, proporcion: div / divisiones(de(p, i)!) })))
      const cantadas = lineas.filter(({ l }) => l.some(tieneLetra))
      if (!cantadas.some(({ l, proporcion }) => tomarLetra(leido.grupos, l, proporcion, venia)) && cantadas.length && !venia) sinLetra.push(i + 1)
    }
    for (const g of leido.grupos) {
      const suya = g.notas.flatMap((x) => hijos(x, 'lyric'))[0]
      if (suya) sostiene = !!hijo(suya, 'extend') || ['begin', 'middle'].includes(texto(suya, 'syllabic') ?? '')
      else if (esSilencio(g)) sostiene = false
    }
    armados.push({ compas, leido })
  })

  if (cual) soltarLigaduras(armados.flatMap(({ leido }) => leido.grupos))
  for (const { compas, leido } of armados) {
    for (const n of leido.grupos.flatMap((g) => [...g.adornos, ...g.notas])) {
      if (pentagrama || cual) quitarHijos(n, 'staff')
      if (cual) poner(n, 'voice', 1)
      // Dónde estaba en la imagen ya no sirve: no hay original para comparar.
      for (const h of [...n.childNodes]) if (h.nodeType === 8) h.remove()
    }
    escribirCompas(compas, leido)
  }
  otras.forEach((p) => p.remove())
  // Una alteración que estaba escrita en la otra voz ahora hace falta acá.
  if (pentagrama || cual) compases.forEach((c) => acordarAlteraciones(c))
  escribirCabecera(raiz, voz, titulo)

  return { musicxml: new XMLSerializer().serializeToString(doc), sinLetra }
}

/** Las anotaciones hechas sobre su pentagrama, listas para la obra nueva. Las compartidas con otros quedan en la original. */
export function llevarMarcas(marcas: Marca[], partes: Parte[], voz: Voz, obraId: string): Marca[] {
  const antes = partes.slice(0, partes.findIndex((p) => p.id === voz.parte)).reduce((n, p) => n + p.pentagramas, 0)
  const { pentagramas } = partes.find((p) => p.id === voz.parte)!
  const desde = antes + (voz.pentagrama ?? 1) - 1
  const hasta = voz.pentagrama ? desde : antes + pentagramas - 1
  return marcas
    .filter((m) => m.version === 'digital' && m.tramos.every((t) => t.pentagrama >= desde && t.pentagrama <= hasta))
    .map((m) => ({ ...m, id: crypto.randomUUID(), obraId, tramos: m.tramos.map((t) => ({ ...t, pentagrama: t.pentagrama - desde })) }))
}

/** Qué se puede elegir al sacar una voz: solo se pregunta lo que cambia algo. `canta`: no es un instrumento. */
export function loQueFalta(musicxml: string, voz: Voz, canta: boolean): { acordes?: 'suyos' | 'de otra'; letraAjena: boolean } {
  const doc = new DOMParser().parseFromString(musicxml, 'application/xml')
  const partes = hijos(doc.documentElement, 'part')
  const mia = partes.find((p) => p.id === voz.parte)
  const conTexto = new Set(partes.filter((p) => p !== mia).flatMap((p) => hijos(p, 'measure').flatMap((c, i) => (c.querySelector('lyric') ? [i] : []))))
  return {
    acordes: mia?.querySelector('harmony') ? 'suyos' : doc.querySelector('harmony') ? 'de otra' : undefined,
    letraAjena: !!mia && canta && hijos(mia, 'measure').some((c, i) => conTexto.has(i) && !!c.querySelector('pitch') && !c.querySelector('lyric')),
  }
}
