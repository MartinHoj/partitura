import { simplificar } from './texto'

/** Una canción sin derechos de autor, para agregar con un toque. El catálogo lo arma `scripts/libres.mjs`. */
export interface Libre {
  titulo: string
  autor: string
  /** El autor con el apellido adelante. */
  orden: string
  /** El conjunto al que pertenece y su número, como “Winterreise, D.911, n.º 1”. */
  ciclo?: string
  letra?: string
  idiomas: string[]
  /** Quiénes cantan y tocan. */
  voces: string
  /** Se canta de a dos o más. */
  varias?: boolean
  ruta: string
}

export interface Catalogo { origen: string; canciones: Libre[] }

export interface Filtro { texto: string; autor?: string; idioma?: string; varias?: boolean }

const IDIOMAS: Record<string, string> = {
  de: 'alemán', es: 'español', fr: 'francés', haw: 'hawaiano', en: 'inglés', it: 'italiano', pl: 'polaco', pt: 'portugués', sv: 'sueco',
}
export const nombrarIdioma = (codigo: string) => IDIOMAS[codigo] ?? codigo

let leido: Promise<Catalogo> | undefined

/** Viene con la app: se puede mirar sin internet. */
export function leerCatalogo(): Promise<Catalogo> {
  leido ??= fetch('libres.json').then((r) => {
    if (!r.ok) throw new Error(`No se encontró el catálogo (${r.status}).`)
    return r.json() as Promise<Catalogo>
  })
  leido.catch(() => { leido = undefined })
  return leido
}

/** Sin acentos, mayúsculas ni signos: "Op.48" se encuentra como "op 48", y "Weiß" como "weiss". */
const allanar = (s: string) => simplificar(s).replace(/ß/g, 'ss').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

const allanadas = new WeakMap<Libre, { titulo: string; todo: string }>()
function allanada(c: Libre) {
  let a = allanadas.get(c)
  if (!a) {
    const { titulo, autor, ciclo = '', letra = '', idiomas, voces } = c
    allanadas.set(c, a = { titulo: allanar(titulo), todo: allanar([titulo, autor, ciclo, letra, ...idiomas.map(nombrarIdioma), voces].join(' ')) })
  }
  return a
}

/** Las que tienen todas las palabras, estén donde estén. Primero las que llevan más en el título y, entre esas, las de título más corto. */
export function buscar(canciones: Libre[], { texto, autor, idioma, varias }: Filtro): Libre[] {
  const palabras = allanar(texto).split(' ').filter(Boolean)
  const puntos = (c: Libre) => {
    const { titulo } = allanada(c)
    const enTitulo = palabras.filter((p) => titulo.includes(p)).length
    return enTitulo && enTitulo + 1 / titulo.split(' ').length
  }
  return canciones
    .filter((c) => (!autor || c.autor === autor) && (!idioma || c.idiomas.includes(idioma)) && (!varias || c.varias) && palabras.every((p) => allanada(c).todo.includes(p)))
    .map((c) => ({ c, puntos: puntos(c) }))
    .sort((a, b) => b.puntos - a.puntos)
    .map(({ c }) => c)
}

/** Cada autor con cuántas canciones tiene, por apellido. */
export function contarPorAutor(canciones: Libre[]): { autor: string; orden: string; cuantas: number }[] {
  const autores = new Map<string, { autor: string; orden: string; cuantas: number }>()
  for (const { autor, orden } of canciones) {
    const a = autores.get(autor)
    if (a) a.cuantas++
    else autores.set(autor, { autor, orden, cuantas: 1 })
  }
  return [...autores.values()].sort((a, b) => a.orden.localeCompare(b.orden, 'es'))
}

/** Los idiomas que hay, del que tiene más canciones al que tiene menos. */
export function contarIdiomas(canciones: Libre[]): string[] {
  const cuantas = new Map<string, number>()
  for (const i of canciones.flatMap((c) => c.idiomas)) cuantas.set(i, (cuantas.get(i) ?? 0) + 1)
  return [...cuantas].sort((a, b) => b[1] - a[1]).map(([i]) => i)
}

export async function traer(origen: string, { ruta, titulo }: Libre, corte: AbortSignal): Promise<File> {
  let estado = 0
  try {
    const r = await fetch(origen + ruta.split('/').map(encodeURIComponent).join('/'), { signal: corte, credentials: 'omit', referrerPolicy: 'no-referrer' })
    estado = r.status
    if (r.ok) return new File([await r.blob()], `${titulo}.mxl`)
  } catch { /* Sin internet, o tardó demasiado. */ }
  throw new Error(estado >= 400 ? 'No se pudo bajar. Probá de nuevo más tarde.' : 'No se pudo bajar. Fijate si hay internet y probá de nuevo.')
}

/** Otros catálogos, que no dejan bajar desde una app: se abren en el navegador. */
export const OTROS = [
  { nombre: 'ChoralWiki', que: 'obras para coro', buscarEn: (t: string) => `https://www.cpdl.org/wiki/index.php${t && `?search=${encodeURIComponent(t)}`}` },
  // Su propio buscador hace esto: busca con Google dentro del sitio.
  { nombre: 'IMSLP', que: 'partituras antiguas de todo tipo', buscarEn: (t: string) => (t ? `https://www.google.com/search?q=${encodeURIComponent(`site:imslp.org ${t}`)}` : 'https://imslp.org/wiki/Main_Page') },
]
