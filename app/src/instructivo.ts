import texto from '../../docs/instructivo.md?raw'

/** El instructivo es el mismo archivo que se lee en GitHub. Las capturas van dentro de la app, para verlo sin internet. */
const CAPTURAS = import.meta.glob<string>('../../docs/capturas/*.png', { eager: true, query: '?url', import: 'default' })

/** En qué título del instructivo está cada cosa que se puede estar haciendo. */
export const TEMAS = {
  leer: 'Leer',
  anotar: 'Anotar',
  convertir: 'Convertir a partitura digital',
  tono: 'Cambiar el tono',
  ocultar: 'Ocultar compases',
  escuchar: 'Escuchar',
  grabar: 'Grabarse',
  afinar: 'Afinar la voz',
  corregir: 'Corregir errores',
  listas: 'Armar listas para ensayos y conciertos',
} as const
export type Tema = keyof typeof TEMAS

export type Trozo = string | { negrita: string } | { codigo: string }
export type Bloque =
  | { tipo: 'parrafo'; trozos: Trozo[] }
  | { tipo: 'lista'; numerada: boolean; items: Trozo[][] }
  | { tipo: 'tabla'; filas: Trozo[][][] }
  | { tipo: 'capturas'; capturas: { url: string; descripcion: string }[] }
export interface Seccion { titulo: string; nivel: number; bloques: Bloque[] }

const enTrozos = (linea: string): Trozo[] => linea.split(/(\*\*.+?\*\*|`.+?`)/).filter(Boolean).map((t) =>
  t.startsWith('**') ? { negrita: t.slice(2, -2) } : t.startsWith('`') ? { codigo: t.slice(1, -1) } : t)

function leerCaptura(archivo: string, descripcion: string) {
  const url = CAPTURAS[`../../docs/${archivo}`]
  if (!url) throw new Error(`Falta la captura ${archivo}`)
  return { url, descripcion }
}

/** Entiende solo el Markdown que usa el instructivo: títulos, párrafos, listas, tablas, capturas, negrita y código. */
export function leerInstructivo(markdown: string): Seccion[] {
  const secciones: Seccion[] = []
  // Las líneas seguidas de una lista o de una tabla van juntas; una línea vacía las corta.
  let seguido = false
  for (const linea of markdown.split('\n').map((l) => l.trim())) {
    const titulo = /^(#+) (.+)/.exec(linea)
    if (titulo) secciones.push({ nivel: titulo[1]!.length, titulo: titulo[2]!, bloques: [] })
    const bloques = secciones.at(-1)?.bloques
    if (titulo || !linea || !bloques) {
      seguido = false
      continue
    }
    const ultimo = seguido ? bloques.at(-1) : undefined
    const item = /^(?:-|(\d+)\.) (.+)/.exec(linea)
    seguido = true
    if (linea.startsWith('<img')) {
      bloques.push({ tipo: 'capturas', capturas: [...linea.matchAll(/<img src="(.+?)".*? alt="(.*?)">/g)].map((m) => leerCaptura(m[1]!, m[2]!)) })
    } else if (linea.startsWith('|')) {
      if (/^[|\s:-]+$/.test(linea)) continue
      const fila = linea.slice(1, -1).split('|').map((c) => enTrozos(c.trim()))
      if (ultimo?.tipo === 'tabla') ultimo.filas.push(fila)
      else bloques.push({ tipo: 'tabla', filas: [fila] })
    } else if (item) {
      const numerada = item[1] !== undefined
      if (ultimo?.tipo === 'lista' && ultimo.numerada === numerada) ultimo.items.push(enTrozos(item[2]!))
      else bloques.push({ tipo: 'lista', numerada, items: [enTrozos(item[2]!)] })
    } else bloques.push({ tipo: 'parrafo', trozos: enTrozos(linea) })
  }
  return secciones
}

export const INSTRUCTIVO = leerInstructivo(texto)
