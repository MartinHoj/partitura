import negrita from '@fontsource/tinos/files/tinos-latin-700-normal.woff2?url'
import negritaCursiva from '@fontsource/tinos/files/tinos-latin-700-italic.woff2?url'
import cursiva from '@fontsource/tinos/files/tinos-latin-400-italic.woff2?url'
import normal from '@fontsource/tinos/files/tinos-latin-400-normal.woff2?url'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { leerCajas, ubicar, type Caja } from './anclas'
import * as datos from './datos'
import type { Lectura, Marca, Obra, Version } from './datos'
import { escribirPdf } from './escribirPdf'
import { Dibujo } from './Hoja'
import { identificar } from './importar'
import { crearMotor } from './motor'
import { leerPartes, pentagramasVisibles } from './partes'
import { abrirPdf } from './pdf'
import { limpiarNombre } from './texto'

/** Con esta definición no se notan los puntos al imprimir. */
const POR_PULGADA = 300
/** Una hoja A4 completa con esa definición. */
const MAX_PIXELES = 8_800_000
const CALIDAD = 0.92

/** La hoja A4 de la partitura digital, en píxeles de pantalla: 96 por pulgada. */
const A4 = { ancho: 794, alto: 1123, puntos: 595 }
/** Verovio deja además su propio margen. */
const MARGEN = { lado: 18, arriba: 64, abajo: 36 }
/** Con esta escala, un pentagrama impreso mide unos 7 mm. */
const TAMANO = 36

export interface Pedido { version: Version; conMarcas: boolean }

export function nombrar({ titulo }: Pick<Obra, 'titulo'>, { version, conMarcas }: Pedido): string {
  const detalle = [version === 'digital' && 'digital', conMarcas && 'anotada'].filter(Boolean).join(', ')
  return `${limpiarNombre(titulo)}${detalle && ` (${detalle})`}.pdf`
}

/** Arma un PDF para imprimir o mandar, página por página. El original no se toca. */
export async function exportar(
  id: string, { version, conMarcas }: Pedido, escribir: Escribir, alAvanzar: Avance, senal: AbortSignal,
): Promise<void> {
  const obra = (await datos.leerObra(id))!
  const contenido = await datos.leerArchivo(id, version)
  const marcas = conMarcas ? (await datos.leerMarcas(id)).filter((m) => m.version === version) : []
  await armar(typeof contenido === 'string' ? digital({ ...obra, musicxml: identificar(contenido), marcas }) : original(contenido, marcas), escribir, alAvanzar, senal)
}

/** Una partitura digital que puede no estar en la biblioteca. */
export interface Suelta extends Pick<Obra, 'titulo' | 'autor'> {
  musicxml: string
  marcas: Marca[]
  lectura: Pick<Lectura, 'semitonos' | 'partes' | 'ocultos'>
}

export const exportarSuelta = (suelta: Suelta, escribir: Escribir, alAvanzar: Avance, senal: AbortSignal) => armar(digital(suelta), escribir, alAvanzar, senal)

type Escribir = (trozo: Uint8Array) => Promise<void>
type Avance = (hechas: number, total: number) => void

async function armar(hojas: AsyncGenerator<HojaLista, void>, escribir: Escribir, alAvanzar: Avance, senal: AbortSignal): Promise<void> {
  const pdf = escribirPdf(escribir)
  let hechas = 0
  for await (const { total, canvas, puntos } of hojas) {
    senal.throwIfAborted()
    const jpeg = await new Promise<Blob | null>((listo) => canvas.toBlob(listo, 'image/jpeg', CALIDAD))
    if (!jpeg) throw new Error('No alcanzó la memoria para armar el PDF.')
    await pdf.pagina({ jpeg: new Uint8Array(await jpeg.arrayBuffer()), ancho: canvas.width, alto: canvas.height, puntos })
    canvas.width = canvas.height = 0 // Libera la memoria ya mismo.
    alAvanzar(++hechas, total)
    senal.throwIfAborted()
  }
  await pdf.terminar()
}

interface HojaLista { total: number; canvas: HTMLCanvasElement; puntos: number }

async function* original(contenido: ArrayBuffer, marcas: Marca[]): AsyncGenerator<HojaLista, void> {
  const pdf = await abrirPdf(contenido)
  try {
    for (let n = 1; n <= pdf.paginas; n++) {
      const { ancho, alto } = await pdf.medidas(n)
      const hoja = await pdf.dibujar(n, ancho, POR_PULGADA / 72, MAX_PIXELES)
      const capa = await dibujarMarcas(marcas, [{ compas: `p${n}`, pentagrama: 0, x: 0, y: 0, ancho, alto }], ancho, alto)
      const canvas = enBlanco(hoja.width, hoja.height)
      const g = canvas.getContext('2d')!
      // La hoja va última: así las marcas no tapan la música.
      for (const c of [capa, hoja]) if (c) g.drawImage(c, 0, 0, canvas.width, canvas.height)
      hoja.width = hoja.height = 0
      yield { total: pdf.paginas, canvas, puntos: Number(ancho.toFixed(2)) }
    }
  } finally {
    pdf.cerrar()
  }
}

/** En el tono y con las partes y compases que tiene a la vista. */
async function* digital({ musicxml, marcas, lectura, ...datosDeObra }: Suelta): AsyncGenerator<HojaLista, void> {
  const motor = crearMotor()
  const medidor = document.createElement('div')
  medidor.style.cssText = `position:fixed;left:-9999px;top:0;width:${A4.ancho}px;height:${A4.alto}px;visibility:hidden`
  document.body.append(medidor)
  try {
    const { semitonos, partes, ocultos } = lectura
    const [ancho, alto] = [A4.ancho - 2 * MARGEN.lado, A4.alto - MARGEN.arriba - MARGEN.abajo]
    const { paginas } = await motor.pedir({ tipo: 'abrir', musicxml, compas: '', vista: { ancho, alto, tamano: TAMANO, semitonos, partes, ocultos } })
    const numeros = pentagramasVisibles(leerPartes(musicxml), partes)
    const letra = await incluirLetra()
    // El lienzo no espera a que cargue la letra: usaría otra.
    await Promise.all(Object.values(LETRAS).map((l) => document.fonts.load(l)))
    const escala = POR_PULGADA / 96
    for (let n = 1; n <= paginas!; n++) {
      const { svg } = await motor.pedir({ tipo: 'pagina', pagina: n })
      medidor.innerHTML = svg!
      const capa = await dibujarMarcas(marcas, leerCajas(medidor, numeros), ancho, alto)
      const dibujo = medidor.querySelector('svg')!
      dibujo.insertAdjacentHTML('afterbegin', `<style>${letra} svg { color: #000; fill: #000; }</style>`)
      const musica = await aImagen(dibujo, ancho, alto)
      const canvas = enBlanco(Math.round(A4.ancho * escala), Math.round(A4.alto * escala))
      const g = canvas.getContext('2d')!
      g.scale(escala, escala)
      for (const c of [capa, musica]) if (c) g.drawImage(c, MARGEN.lado, MARGEN.arriba, ancho, alto)
      encabezar(g, datosDeObra, n, paginas!)
      yield { total: paginas!, canvas, puntos: A4.puntos }
    }
  } finally {
    motor.cerrar()
    medidor.remove()
  }
}

const LETRAS = { titulo: '700 24px Times', autor: '400 14px Times', repetido: 'italic 400 13px Times', numero: '400 13px Times' }

function encabezar(g: CanvasRenderingContext2D, { titulo, autor }: Pick<Obra, 'titulo' | 'autor'>, pagina: number, paginas: number) {
  const borde = MARGEN.lado + 22
  g.fillStyle = '#000'
  const escribir = (texto: string, letra: string, lado: 'left' | 'center' | 'right', y: number) => {
    g.font = letra
    g.textAlign = lado
    g.fillText(texto, lado === 'left' ? borde : lado === 'right' ? A4.ancho - borde : A4.ancho / 2, y, A4.ancho - 2 * borde)
  }
  if (pagina === 1) {
    escribir(titulo, LETRAS.titulo, 'center', 44)
    if (autor) escribir(autor, LETRAS.autor, 'right', 66)
  } else {
    escribir(titulo, LETRAS.repetido, 'left', 40)
  }
  if (paginas > 1) escribir(`${pagina}`, LETRAS.numero, 'center', A4.alto - 26)
}

/** Siempre papel blanco, aunque la app esté en oscuro. */
function enBlanco(ancho: number, alto: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = ancho
  canvas.height = alto
  const g = canvas.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, ancho, alto)
  return canvas
}

/** Las marcas, dibujadas igual que en la app sobre papel claro. */
async function dibujarMarcas(marcas: Marca[], cajas: Caja[], ancho: number, alto: number): Promise<HTMLImageElement | undefined> {
  const suyas = marcas.filter((m) => m.tramos.some((t) => ubicar(t, cajas)))
  if (!suyas.length) return undefined
  const lugar = document.createElement('div')
  const raiz = createRoot(lugar)
  flushSync(() => raiz.render(<svg><style>{estiloDeMarcas()}</style>{suyas.map((m) => <Dibujo key={m.id} marca={m} cajas={cajas} />)}</svg>))
  try {
    return await aImagen(lugar.querySelector('svg')!, ancho, alto)
  } finally {
    raiz.unmount()
  }
}

/** Una imagen no ve los estilos de la página: los colores del papel claro van adentro. */
function estiloDeMarcas(): string {
  const muestra = document.createElement('i')
  muestra.dataset.hoja = 'claro'
  document.body.append(muestra)
  const valores = getComputedStyle(muestra)
  const [marca, resaltador, resaltado] = ['--marca', '--resaltador', '--resaltado'].map((v) => valores.getPropertyValue(v))
  muestra.remove()
  return `svg { --marca: ${marca}; --resaltador: ${resaltador}; } .resaltador { opacity: ${resaltado}; } text { font-family: system-ui, sans-serif; font-weight: 500; }`
}

async function aImagen(svg: SVGSVGElement, ancho: number, alto: number): Promise<HTMLImageElement> {
  svg.setAttribute('width', `${ancho}`)
  svg.setAttribute('height', `${alto}`)
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }))
  try {
    const imagen = new Image()
    imagen.src = url
    await imagen.decode()
    return imagen
  } finally {
    URL.revokeObjectURL(url)
  }
}

let conLetra: Promise<string> | undefined

/** La letra de la música también va adentro de la imagen. */
function incluirLetra(): Promise<string> {
  return conLetra ??= Promise.all(([[normal, 400, 'normal'], [cursiva, 400, 'italic'], [negrita, 700, 'normal'], [negritaCursiva, 700, 'italic']] as const).map(async ([url, peso, estilo]) => {
    const archivo = await (await fetch(url)).blob()
    const texto = await new Promise<string>((listo) => {
      const lector = new FileReader()
      lector.onload = () => listo(lector.result as string)
      lector.readAsDataURL(archivo)
    })
    return `@font-face { font-family: Times; font-weight: ${peso}; font-style: ${estilo}; src: url(${texto}) format('woff2'); }`
  })).then((reglas) => reglas.join(' '))
}
