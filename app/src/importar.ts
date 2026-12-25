import { strFromU8, unzipSync } from 'fflate'
import type { Contenido, Version } from './datos'

export interface Importado {
  titulo: string
  autor: string
  version: Version
  contenido: Contenido
}

const NO_ES = 'No es un PDF ni una partitura MusicXML.'

/** Reconoce un archivo por su contenido: la extensión se pierde o se cambia al compartirlo. */
export function interpretar(nombre: string, bytes: Uint8Array): Importado {
  const inicio = strFromU8(bytes.subarray(0, 1024), true)
  // Un ZIP con un PDF adentro también lo tiene al principio.
  if (!inicio.startsWith('PK') && inicio.includes('%PDF-')) {
    const contenido = bytes.slice().buffer
    return { titulo: tituloDeArchivo(nombre), autor: '', version: 'pdf', contenido }
  }
  const musicxml = decodificar(inicio.startsWith('PK') ? descomprimir(bytes) : bytes)
  return { ...leerCabecera(musicxml, nombre), version: 'digital', contenido: musicxml }
}

export function tituloDeArchivo(nombre: string): string {
  // WhatsApp a veces reemplaza el nombre por uno propio.
  if (/^doc-\d{8}-wa\d+\.?(\w{2,8})?$/i.test(nombre)) return 'Partitura de WhatsApp'
  return nombre.replace(/\.[a-z0-9]{2,8}$/i, '').replace(/[_\s]+/g, ' ').trim() || 'Sin título'
}

function descomprimir(bytes: Uint8Array): Uint8Array {
  let archivos: Record<string, Uint8Array>
  try {
    archivos = unzipSync(bytes)
  } catch {
    throw new Error('El archivo está dañado.')
  }
  if (Object.keys(archivos).some((n) => n.endsWith('.mscx'))) {
    throw new Error('Es un archivo de MuseScore. Desde MuseScore, exportalo como MusicXML.')
  }
  const indice = archivos['META-INF/container.xml']
  const ruta = indice && /full-path="([^"]+)"/.exec(strFromU8(indice))?.[1]
  const principal = (ruta && archivos[ruta]) ||
    Object.entries(archivos).find(([n]) => /^[^/]+\.(musicxml|xml)$/i.test(n))?.[1]
  if (!principal) throw new Error(NO_ES)
  return principal
}

/** Algunos programas exportan MusicXML en UTF-16. */
function decodificar(bytes: Uint8Array): string {
  const [a, b] = bytes
  if (a === 0xff && b === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (a === 0xfe && b === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  return new TextDecoder().decode(bytes)
}

/** Falla si no es una partitura que se pueda leer. */
export function leerCabecera(musicxml: string, nombre: string): { titulo: string; autor: string } {
  if (!/<score-(partwise|timewise)[\s>]/.test(musicxml)) throw new Error(NO_ES)
  const documento = new DOMParser().parseFromString(musicxml, 'application/xml')
  if (documento.querySelector('parsererror')) throw new Error('El archivo está dañado.')
  if (!documento.querySelector('measure')) throw new Error('La partitura está vacía.')
  const texto = (selector: string) => documento.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim()
  return {
    titulo: texto('work > work-title') || texto('movement-title') || tituloDeArchivo(nombre),
    autor: texto('identification > creator[type="composer"]') || texto('identification > creator') || '',
  }
}

/**
 * Numera los compases (c1, c2…) y las notas (n1, n2…). Las marcas se anclan al
 * compás, así que tiene que ser el mismo cada vez que se abre la obra.
 */
export function identificar(musicxml: string): string {
  const porCompas = /<score-timewise[\s>]/.test(musicxml)
  let compases = 0
  let notas = 0
  return musicxml.replace(/<(part|measure|note)(?=[\s/>])([^>]*)>/g, (etiqueta, nombre: string, atributos: string) => {
    if (nombre === 'part') {
      if (!porCompas) compases = 0
      return etiqueta
    }
    const id = nombre === 'measure' ? `c${++compases}` : `n${++notas}`
    return `<${nombre} id="${id}"${atributos.replace(/\sid="[^"]*"/, '')}>`
  })
}
