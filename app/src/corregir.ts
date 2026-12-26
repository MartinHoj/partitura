/**
 * Corrige la partitura digital sobre su documento MusicXML.
 * Las notas se nombran con el identificador que les da `identificar`.
 */

export const FIGURAS = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25, '32nd': 0.125 } as const
export type Figura = keyof typeof FIGURAS

const PASOS = 'CDEFGAB'
const EN_QUINTAS = 'FCGDAEB'
const CASI = 0.001

/** El orden que pide MusicXML para lo que va dentro de una nota. */
const ORDEN = [
  'grace', 'cue', 'chord', 'pitch', 'unpitched', 'rest', 'duration', 'tie', 'instrument', 'footnote', 'level', 'voice', 'type', 'dot', 'accidental',
  'time-modification', 'stem', 'notehead', 'notehead-text', 'staff', 'beam', 'notations', 'lyric', 'play', 'listen',
]

export const hijos = (e: Element, etiqueta: string) => [...e.children].filter((h) => h.tagName === etiqueta)
export const hijo = (e: Element, etiqueta: string) => hijos(e, etiqueta)[0]
export const texto = (e: Element | undefined, ...ruta: string[]) => ruta.reduce<Element | undefined>((x, etiqueta) => x && hijo(x, etiqueta), e)?.textContent?.trim()
export const numero = (e: Element | undefined, ...ruta: string[]) => Number(texto(e, ...ruta) ?? 0)
export const quitarHijos = (e: Element, ...etiquetas: string[]) => etiquetas.forEach((t) => hijos(e, t).forEach((h) => h.remove()))

function crear(padre: Element, etiqueta: string, contenido?: string | number): Element {
  const e = padre.ownerDocument.createElement(etiqueta)
  if (contenido !== undefined) e.textContent = String(contenido)
  return e
}

export function agregar(padre: Element, etiqueta: string, contenido?: string | number): Element {
  return padre.appendChild(crear(padre, etiqueta, contenido))
}

/** Pone un dato en su lugar dentro de la nota y reemplaza el que hubiera. */
export function poner(nota: Element, etiqueta: string, contenido?: string | number): Element {
  quitarHijos(nota, etiqueta)
  return insertar(nota, crear(nota, etiqueta, contenido))
}

export function insertar(nota: Element, nuevo: Element): Element {
  const lugar = ORDEN.indexOf(nuevo.tagName)
  nota.insertBefore(nuevo, [...nota.children].find((h) => ORDEN.indexOf(h.tagName) > lugar) ?? null)
  return nuevo
}

export function buscar(doc: Document, id: string): Element {
  const nota = doc.querySelector(`note[id="${id}"]`)
  if (!nota) throw new Error('Esa nota ya no está.')
  return nota
}

const compasDe = (nota: Element) => nota.closest('measure')!
const parteDe = (e: Element) => e.closest('part')!
const esSilencio = (nota: Element) => !!hijo(nota, 'rest')
const enAcorde = (nota: Element) => !!hijo(nota, 'chord')
const pentagrama = (nota: Element) => texto(nota, 'staff') ?? '1'
const voz = (nota: Element) => texto(nota, 'voice') ?? '1'

/** La nota que da el tiempo a un grupo de notas simultáneas, y todas las del grupo. */
function grupoDe(nota: Element): Element[] {
  let primera = nota
  while (enAcorde(primera)) {
    const antes = primera.previousElementSibling
    if (!antes) break
    primera = antes
  }
  const grupo = [primera]
  for (let s = primera.nextElementSibling; s; s = s.nextElementSibling) {
    if (s.tagName !== 'note' || !enAcorde(s)) break
    grupo.push(s)
  }
  return grupo
}

/** El último valor escrito de un dato de la partitura (armadura, compás, divisiones) hasta un compás. */
function vigente(compas: Element, etiqueta: string): Element | undefined {
  for (let c: Element | null = compas; c; c = c.previousElementSibling) {
    const ultimo = hijos(c, 'attributes').flatMap((a) => hijos(a, etiqueta)).at(-1)
    if (ultimo) return ultimo
  }
  return undefined
}

export const divisiones = (compas: Element) => Number(vigente(compas, 'divisions')?.textContent ?? 1) || 1

/** Cuántas negras dura el compás según su cifra. */
function negrasPorCompas(compas: Element): number {
  const cifra = vigente(compas, 'time')
  const tiempos = texto(cifra, 'beats')?.split('+').reduce((a, b) => a + Number(b), 0)
  const unidad = numero(cifra, 'beat-type')
  return tiempos && unidad ? (tiempos * 4) / unidad : 4
}

const alteracionDeArmadura = (paso: string, quintas: number) => {
  const lugar = EN_QUINTAS.indexOf(paso)
  return quintas > 0 && lugar < quintas ? 1 : quintas < 0 && lugar >= 7 + quintas ? -1 : 0
}

// ---------------------------------------------------------------- lectura

export interface Nota {
  id: string
  compas: string
  silencio: boolean
  paso: string
  alteracion: number
  octava: number
  figura: Figura | undefined
  puntillo: boolean
  /** Es de adorno: no ocupa tiempo. */
  adorno: boolean
  estrofas: { numero: string; texto: string }[]
  acorde: string
}

export function leerNota(doc: Document, id: string): Nota {
  const n = buscar(doc, id)
  const altura = hijo(n, 'pitch')
  const estrofas = hijos(n, 'lyric').map((l) => ({ numero: l.getAttribute('number') ?? '1', texto: leerSilaba(l) }))
  const armonia = acordeSobre(n)
  return {
    id,
    compas: compasDe(n).id,
    silencio: esSilencio(n),
    paso: texto(altura, 'step') ?? '',
    alteracion: numero(altura, 'alter'),
    octava: numero(altura, 'octave'),
    figura: texto(n, 'type') as Figura | undefined,
    puntillo: hijos(n, 'dot').length > 0,
    adorno: !!hijo(n, 'grace'),
    estrofas: estrofas.length ? estrofas : [{ numero: '1', texto: '' }],
    acorde: armonia ? leerAcorde(armonia) : '',
  }
}

/** Un guion al final dice que la palabra sigue en la próxima sílaba. */
function leerSilaba(letra: Element): string {
  const partes = [...letra.children].filter((e) => e.tagName === 'text' || e.tagName === 'elision').map((e) => e.textContent || ' ')
  return partes.join('') + (['begin', 'middle'].includes(texto(letra, 'syllabic') ?? '') ? '-' : '')
}

/** La nota anterior o siguiente de la misma voz. */
export function vecina(doc: Document, id: string, paso: 1 | -1): string | undefined {
  const n = buscar(doc, id)
  const iguales = [...parteDe(n).querySelectorAll('note')].filter((o) => pentagrama(o) === pentagrama(n) && voz(o) === voz(n))
  return iguales[iguales.indexOf(n) + paso]?.id
}

// ---------------------------------------------------------------- altura

/** Sube o baja por la escala de la tonalidad. */
export function moverPorPasos(doc: Document, id: string, pasos: number): void {
  const n = buscar(doc, id)
  const altura = hijo(n, 'pitch')
  if (!altura) return
  const lugar = PASOS.indexOf(texto(altura, 'step')!) + 7 * numero(altura, 'octave') + pasos
  const [paso, octava] = [PASOS[((lugar % 7) + 7) % 7]!, Math.floor(lugar / 7)]
  if (octava < 0 || octava > 9) return
  escribirAltura(n, paso, octava, alteracionPrevia(n, paso, octava))
}

export function alterar(doc: Document, id: string, alteracion: number): void {
  const n = buscar(doc, id)
  const altura = hijo(n, 'pitch')
  if (altura) escribirAltura(n, texto(altura, 'step')!, numero(altura, 'octave'), alteracion)
}

function escribirAltura(n: Element, paso: string, octava: number, alteracion: number): void {
  const lineas = [lineaDe(n), `${paso}${octava}`]
  const altura = poner(n, 'pitch')
  agregar(altura, 'step', paso)
  if (alteracion) agregar(altura, 'alter', alteracion)
  agregar(altura, 'octave', octava)
  quitarHijos(n, 'accidental')
  acordarAlteraciones(compasDe(n), lineas)
}

const lineaDe = (n: Element) => `${texto(n, 'pitch', 'step')}${texto(n, 'pitch', 'octave')}`

interface Ubicada { nota: Element; inicio: number }

/** Las notas de un compás con el momento en que empieza cada una, en divisiones. */
function enElTiempo(compas: Element): { notas: Ubicada[]; finales: number[] } {
  const notas: Ubicada[] = []
  const finales: number[] = []
  let [ahora, inicio] = [0, 0]
  for (const e of compas.children) {
    const dura = numero(e, 'duration')
    if (e.tagName === 'backup') {
      finales.push(ahora)
      ahora -= dura
    } else if (e.tagName === 'forward') ahora += dura
    else if (e.tagName === 'note') {
      if (!enAcorde(e)) {
        inicio = ahora
        ahora += dura
      }
      notas.push({ nota: e, inicio })
    }
  }
  finales.push(ahora)
  return { notas, finales }
}

/** Qué alteración rige para una altura justo antes de una nota: la del compás o, si no, la de la armadura. */
function alteracionPrevia(n: Element, paso: string, octava: number): number {
  const { notas } = enElTiempo(compasDe(n))
  const suyo = notas.find((u) => u.nota === n)!.inicio
  const antes = notas.filter((u) => u.nota !== n && u.inicio < suyo && pentagrama(u.nota) === pentagrama(n)
    && texto(u.nota, 'pitch', 'step') === paso && numero(u.nota, 'pitch', 'octave') === octava)
  const ultima = antes.toSorted((a, b) => a.inicio - b.inicio).at(-1)
  return ultima ? numero(ultima.nota, 'pitch', 'alter') : alteracionDeArmadura(paso, Number(texto(vigente(compasDe(n), 'key'), 'fifths') ?? 0))
}

const DIBUJO: Record<number, string> = { [-2]: 'flat-flat', [-1]: 'flat', 0: 'natural', 1: 'sharp', 2: 'double-sharp' }

/** Dibuja los sostenidos, bemoles y becuadros que hacen falta en un compás. Saca los que sobran solo en las líneas que se tocaron: otros pueden ser recordatorios del original. */
export function acordarAlteraciones(compas: Element, tocadas: string[] = []): void {
  for (const { nota } of enElTiempo(compas).notas) {
    const altura = hijo(nota, 'pitch')
    if (!altura) continue
    const alteracion = numero(altura, 'alter')
    const escrita = hijo(nota, 'accidental')
    if (alteracion !== alteracionPrevia(nota, texto(altura, 'step')!, numero(altura, 'octave'))) {
      if (escrita?.textContent !== DIBUJO[alteracion]) poner(nota, 'accidental', DIBUJO[alteracion])
    } else if (escrita && (escrita.textContent !== DIBUJO[alteracion] || tocadas.includes(lineaDe(nota)))) escrita.remove()
  }
}

// ---------------------------------------------------------------- duración

/** Si la duración no entra en las divisiones de la parte, las hace más finas. */
function enDivisiones(nota: Element, negras: number): number {
  const compas = compasDe(nota)
  let factor = 1
  while (factor < 64 && Math.abs(negras * divisiones(compas) * factor - Math.round(negras * divisiones(compas) * factor)) > CASI) factor *= 2
  if (factor > 1) {
    for (const e of parteDe(nota).querySelectorAll('divisions, duration, offset')) e.textContent = String(Number(e.textContent) * factor)
  }
  return Math.round(negras * divisiones(compas))
}

/** Lo que se alarga o acorta una nota se compensa en el retroceso que viene después, así las otras voces no se corren. */
function compensar(ultima: Element, cambio: number): void {
  for (let s = ultima.nextElementSibling; s && cambio; s = s.nextElementSibling) {
    if (s.tagName !== 'backup') continue
    const dura = numero(s, 'duration') + cambio
    if (dura > 0) hijo(s, 'duration')!.textContent = String(dura)
    else s.remove()
    return
  }
}

export function cambiarFigura(doc: Document, id: string, figura: Figura, puntillo: boolean): void {
  const grupo = grupoDe(buscar(doc, id))
  const primera = grupo[0]!
  if (hijo(primera, 'grace')) {
    grupo.forEach((n) => poner(n, 'type', figura))
    return
  }
  const irregular = hijo(primera, 'time-modification')
  const proporcion = irregular ? numero(irregular, 'normal-notes') / numero(irregular, 'actual-notes') : 1
  const dura = enDivisiones(primera, FIGURAS[figura] * (puntillo ? 1.5 : 1) * proporcion)
  const cambio = dura - numero(primera, 'duration')
  for (const n of grupo) {
    poner(n, 'duration', dura)
    poner(n, 'type', figura)
    quitarHijos(n, 'dot')
    if (puntillo) poner(n, 'dot')
    hijo(n, 'rest')?.removeAttribute('measure')
  }
  compensar(grupo.at(-1)!, cambio)
  agruparCorcheas(compasDe(primera), voz(primera))
}

/** Une con barras las corcheas y semicorcheas de cada tiempo. */
function agruparCorcheas(compas: Element, deVoz: string): void {
  const cifra = vigente(compas, 'time')
  const compuesto = numero(cifra, 'beat-type') === 8 && Number(texto(cifra, 'beats')) % 3 === 0
  const tiempo = divisiones(compas) * (compuesto ? 1.5 : 1)
  const grupos: Element[][] = []
  let anterior: string | undefined
  for (const { nota, inicio } of enElTiempo(compas).notas) {
    if (voz(nota) !== deVoz) continue
    quitarHijos(nota, 'beam')
    if (enAcorde(nota)) continue
    const unible = !esSilencio(nota) && !hijo(nota, 'grace') && ['eighth', '16th', '32nd'].includes(texto(nota, 'type') ?? '')
    const lugar = unible ? `${pentagrama(nota)} ${Math.floor(inicio / tiempo + CASI)}` : undefined
    if (lugar && lugar === anterior) grupos.at(-1)!.push(nota)
    else if (lugar) grupos.push([nota])
    anterior = lugar
  }
  for (const grupo of grupos) {
    if (grupo.length < 2) continue
    grupo.forEach((n, i) => poner(n, 'beam', i === 0 ? 'begin' : i === grupo.length - 1 ? 'end' : 'continue').setAttribute('number', '1'))
  }
}

// ---------------------------------------------------------------- notas y silencios

export function alternarSilencio(doc: Document, id: string): void {
  const n = buscar(doc, id)
  const [primera, ...otras] = grupoDe(n)
  if (esSilencio(n)) {
    const figura = texto(n, 'type')
    const [paso, octava] = alturaCercana(n)
    quitarHijos(n, 'rest')
    if (!figura) poner(n, 'type', 'whole')
    escribirAltura(n, paso, octava, alteracionPrevia(n, paso, octava))
  } else {
    otras.forEach((o) => o.remove())
    quitarHijos(primera!, 'pitch', 'unpitched', 'accidental', 'tie', 'stem', 'notehead', 'notations', 'lyric')
    poner(primera!, 'rest')
    primera!.id = id
    acordarAlteraciones(compasDe(primera!))
  }
  agruparCorcheas(compasDe(primera!), voz(primera!))
}

/** Una altura razonable para una nota nueva: la más cercana del mismo pentagrama. */
function alturaCercana(n: Element): [string, number] {
  const iguales = [...parteDe(n).querySelectorAll('note')].filter((o) => o === n || (pentagrama(o) === pentagrama(n) && hijo(o, 'pitch')))
  const lugar = iguales.indexOf(n)
  const cercana = iguales[lugar - 1] ?? iguales[lugar + 1]
  return cercana ? [texto(cercana, 'pitch', 'step')!, numero(cercana, 'pitch', 'octave')] : ['B', 4]
}

/** Agrega después una nota igual, sin letra, y devuelve su identificador. */
export function agregarDespues(doc: Document, id: string): string {
  const grupo = grupoDe(buscar(doc, id))
  const nueva = grupo[0]!.cloneNode(true) as Element
  quitarHijos(nueva, 'tie', 'beam', 'notations', 'lyric', 'accidental')
  hijo(nueva, 'rest')?.removeAttribute('measure')
  nueva.id = `n${Math.max(...[...doc.querySelectorAll('note')].map((n) => Number(n.id.slice(1)) || 0)) + 1}`
  grupo.at(-1)!.after(nueva)
  compensar(nueva, numero(nueva, 'duration'))
  acordarAlteraciones(compasDe(nueva))
  agruparCorcheas(compasDe(nueva), voz(nueva))
  return nueva.id
}

/** Saca una nota. El compás queda más corto, salvo que sea parte de un grupo de notas simultáneas. */
export function quitar(doc: Document, id: string): string | undefined {
  const n = buscar(doc, id)
  const grupo = grupoDe(n)
  const otra = vecina(doc, id, -1) ?? vecina(doc, id, 1)
  const compas = compasDe(n)
  if (grupo.length > 1) {
    if (n === grupo[0]) {
      const sigue = grupo[1]!
      quitarHijos(sigue, 'chord')
      hijos(n, 'lyric').forEach((l) => insertar(sigue, l))
    }
  } else compensar(n, -numero(n, 'duration'))
  const deVoz = voz(n)
  n.remove()
  acordarAlteraciones(compas)
  agruparCorcheas(compas, deVoz)
  return otra
}

// ---------------------------------------------------------------- letra y acordes

export function escribirSilaba(doc: Document, id: string, estrofa: string, escrito: string): void {
  const n = buscar(doc, id)
  const limpio = escrito.trim()
  const sigue = /[-‐‑–]$/.test(limpio)
  const silaba = limpio.replace(/[-‐‑–]+$/, '').trim()
  const deEstrofa = (o: Element) => hijos(o, 'lyric').find((l) => (l.getAttribute('number') ?? '1') === estrofa)
  const iguales = [...parteDe(n).querySelectorAll('note')].filter((o) => o === n || (voz(o) === voz(n) && deEstrofa(o)))
  const [antes, despues] = [iguales[iguales.indexOf(n) - 1], iguales[iguales.indexOf(n) + 1]].map((o) => o && deEstrofa(o))
  deEstrofa(n)?.remove()
  const lugar = (vieneDeGuion: boolean, sigueConGuion: boolean) =>
    vieneDeGuion ? (sigueConGuion ? 'middle' : 'end') : sigueConGuion ? 'begin' : 'single'
  const abierta = (l: Element | undefined) => !!l && ['begin', 'middle'].includes(texto(l, 'syllabic') ?? '')
  if (silaba) {
    const letra = crear(n, 'lyric')
    letra.setAttribute('number', estrofa)
    agregar(letra, 'syllabic', lugar(abierta(antes), sigue))
    agregar(letra, 'text', silaba)
    insertar(n, letra)
  }
  if (despues) {
    const tipo = hijo(despues, 'syllabic') ?? despues.insertBefore(crear(despues, 'syllabic'), despues.firstElementChild)
    tipo.textContent = lugar(silaba ? sigue : abierta(antes), abierta(despues))
  }
}

const LATINOS: Record<string, string> = { do: 'C', re: 'D', mi: 'E', fa: 'F', sol: 'G', la: 'A', si: 'B' }
const TIPOS: Record<string, string> = {
  '': 'major', m: 'minor', min: 'minor', '7': 'dominant', m7: 'minor-seventh', min7: 'minor-seventh', maj7: 'major-seventh', M7: 'major-seventh',
  dim: 'diminished', '°': 'diminished', dim7: 'diminished-seventh', aug: 'augmented', '+': 'augmented', sus4: 'suspended-fourth', sus: 'suspended-fourth',
  sus2: 'suspended-second', '6': 'major-sixth', m6: 'minor-sixth', '9': 'dominant-ninth', m9: 'minor-ninth',
}
const NOTA = '(do|re|mi|fa(?!dd)|sol|la|si|[A-G])([#b♯♭]?)'
const ACORDE = new RegExp(`^${NOTA}(.*?)(?:/${NOTA})?$`, 'i')

/** Entiende "F#m7/C#" y también "Fa#m7/Do#". */
function armarAcorde(doc: Document, escrito: string): Element {
  const m = ACORDE.exec(escrito.replace(/\s+/g, ''))
  if (!m) throw new Error(`“${escrito}” no es un acorde. Escribilo como Sol7, G7 o F#m/C#.`)
  const [, raiz, alteracion, tipo, bajo, alteracionBajo] = m
  const armonia = doc.createElement('harmony')
  const nombrar = (etiqueta: 'root' | 'bass', nombre: string, alterada?: string) => {
    const e = agregar(armonia, etiqueta)
    agregar(e, `${etiqueta}-step`, LATINOS[nombre.toLowerCase()] ?? nombre.toUpperCase())
    if (alterada) agregar(e, `${etiqueta}-alter`, /[#♯]/.test(alterada) ? 1 : -1)
  }
  nombrar('root', raiz!, alteracion)
  const clase = agregar(armonia, 'kind', TIPOS[tipo!] ?? (/^m(?!aj)/.test(tipo!) ? 'minor' : 'major'))
  clase.setAttribute('text', tipo!)
  if (bajo) nombrar('bass', bajo, alteracionBajo)
  return armonia
}

const SIGNO: Record<string, string> = { '1': '#', '-1': 'b', '2': '##', '-2': 'bb' }

export function leerAcorde(armonia: Element): string {
  const nombre = (cual: 'root' | 'bass') => (texto(armonia, cual, `${cual}-step`) ?? '') + (SIGNO[texto(armonia, cual, `${cual}-alter`) ?? ''] ?? '')
  const clase = hijo(armonia, 'kind')
  const tipo = clase?.getAttribute('text') ?? Object.keys(TIPOS).find((t) => TIPOS[t] === clase?.textContent?.trim()) ?? ''
  return nombre('root') + tipo + (hijo(armonia, 'bass') ? `/${nombre('bass')}` : '')
}

/** El acorde escrito justo donde empieza una nota. */
function acordeSobre(nota: Element): Element | undefined {
  for (let s = grupoDe(nota)[0]!.previousElementSibling; s && s.tagName !== 'note'; s = s.previousElementSibling) {
    if (s.tagName === 'harmony' && !numero(s, 'offset')) return s
  }
  return undefined
}

/** Cambia, agrega o, si queda vacío, saca el acorde de una nota. */
export function escribirAcorde(doc: Document, id: string, escrito: string): void {
  const primera = grupoDe(buscar(doc, id))[0]!
  const viejo = acordeSobre(primera)
  const nuevo = escrito.trim() ? armarAcorde(doc, escrito.trim()) : undefined
  if (nuevo) (viejo ?? primera).before(nuevo)
  viejo?.remove()
}

/** Un acorde puede caer donde no empieza ninguna nota: se corrige tocándolo. */
export function acordesDe(doc: Document, compas: string): Element[] {
  return [...doc.querySelectorAll(`measure[id="${compas}"]`)].flatMap((c) => hijos(c, 'harmony'))
}

export function reescribirAcorde(armonia: Element, escrito: string): void {
  if (escrito.trim()) {
    const nuevo = armarAcorde(armonia.ownerDocument, escrito.trim())
    const corrido = hijo(armonia, 'offset')
    if (corrido) nuevo.append(corrido)
    armonia.before(nuevo)
  }
  armonia.remove()
}

// ---------------------------------------------------------------- revisión

/** Compases donde las duraciones no cierran: señal de que la conversión leyó algo mal. */
export function compasesDudosos(doc: Document): string[] {
  const partes = [...doc.querySelectorAll('score-partwise > part')].map((p) => hijos(p, 'measure'))
  const total = partes[0]?.length ?? 0
  return Array.from({ length: total }, (_, i) => i).flatMap((i) => {
    const compases = partes.flatMap((p) => p[i] ?? [])
    const largos = compases.flatMap((c) => enElTiempo(c).finales.map((f) => f / divisiones(c)))
    const esperado = negrasPorCompas(compases[0]!)
    const mayor = Math.max(...largos)
    const parejos = largos.every((l) => Math.abs(l - mayor) < CASI)
    // Una anacrusa, el final o el corte de una repetición pueden ser más cortos, si todas las partes lo son.
    const borde = i === 0 || i === total - 1 || compases.some((c) => c.getAttribute('implicit') === 'yes' || c.querySelector('barline > repeat, barline > ending'))
    const bien = parejos && (Math.abs(mayor - esperado) < CASI || (borde && mayor < esperado))
    return bien ? [] : [compases[0]!.id]
  })
}

export interface Tramo {
  /** Números de orden de los compases, desde 1. */
  desde: number
  hasta: number
  /** En qué página con música del PDF está y entre qué alturas, en puntos. Falta si no salió de una conversión. */
  original?: { orden: number; arriba: number; abajo: number }
}

const PUNTOS = 72 / 300 // El conversor mira la página a 300 puntos por pulgada.
const DE_A = 4

/** Divide la obra como los renglones del original, para compararlos de a uno. */
export function dividir(doc: Document): Tramo[] {
  const partes = [...doc.querySelectorAll('score-partwise > part')].map((p) => hijos(p, 'measure'))
  const compases = partes[0] ?? []
  const saltos = compases.flatMap((c, i) => (i && hijos(c, 'print').some((p) => p.getAttribute('new-system') === 'yes' || p.getAttribute('new-page') === 'yes') ? [i] : []))
  const cortes = saltos.length ? saltos : compases.flatMap((_, i) => (i && i % DE_A === 0 ? [i] : []))
  let orden = 0
  let anterior = -Infinity
  return [0, ...cortes].map((inicio, k) => {
    const fin = cortes[k] ?? compases.length
    const alturas = partes.flatMap((p) => p.slice(inicio, fin)).flatMap((c) => hijos(c, 'note').flatMap((n) => alturaEnImagen(n) ?? []))
    const tramo: Tramo = { desde: inicio + 1, hasta: fin }
    if (alturas.length) {
      const [arriba, abajo] = [Math.min(...alturas) * PUNTOS, Math.max(...alturas) * PUNTOS]
      if (arriba < anterior) orden++
      anterior = arriba
      tramo.original = { orden, arriba, abajo }
    }
    return tramo
  })
}

/** homr deja en un comentario de cada nota dónde la vio. */
function alturaEnImagen(nota: Element): number | undefined {
  for (const h of nota.childNodes) {
    const m = h.nodeType === 8 && /imgpos:\s*-?[\d.]+,\s*(-?[\d.]+)/.exec(h.nodeValue ?? '')
    if (m) return Number(m[1])
  }
  return undefined
}
