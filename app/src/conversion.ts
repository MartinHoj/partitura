import { useSyncExternalStore } from 'react'
import * as datos from './datos'
import { interpretar } from './importar'
import { pedirCredencial } from './ingreso'
import { pedirLlave, Rechazo } from './sincro'

const SERVIDOR: string = import.meta.env.VITE_SERVIDOR ?? 'https://partitura-lyart.vercel.app'
/** El mismo conversor en Neon. Es más lento: se usa si el de Vercel no puede. Vacío: no hay respaldo. */
const RESPALDO: string = import.meta.env.VITE_CONVERSOR ?? 'https://br-purple-art-bo4ofwzp-conversor.compute.c-11.us-east-2.aws.neon.tech'

/** Medido en Vercel: preparar la máquina y convertir una página. */
export const minutosEstimados = (paginas: number) => Math.max(1, Math.round((15 + paginas * 40) / 60))

export type Estado =
  | { paso: 'espera' | 'preparando' }
  | { paso: 'convirtiendo'; hechas: number; total: number; lento?: boolean }
  | { paso: 'lista'; salteadas: number[] }
  | { paso: 'falla'; mensaje: string }

interface Maquina { nombre: string; url: string; clave: string }

/** Un lugar donde corre el conversor. */
interface Conversor {
  convertir(pagina: number): Promise<{ musicxml: string }>
  juntar(paginas: string[]): Promise<{ musicxml: string }>
  soltar(): void
  lento?: boolean
}

const estados = new Map<string, Estado>()
const cortes = new Map<string, AbortController>()
const oyentes = new Set<() => void>()
/** El servidor da una máquina por persona, así que las obras se convierten de a una. */
let turno: Promise<unknown> = Promise.resolve()

function avisar(id: string, estado: Estado | undefined) {
  if (estado) estados.set(id, estado)
  else estados.delete(id)
  oyentes.forEach((o) => o())
}

export function useConversion(id: string): Estado | undefined {
  return useSyncExternalStore(
    (o) => {
      oyentes.add(o)
      return () => oyentes.delete(o)
    },
    () => estados.get(id),
  )
}

export const estadoDe = (id: string) => estados.get(id)
export const olvidar = (id: string) => avisar(id, undefined)

/** Corta la conversión. Las páginas ya convertidas quedan guardadas. */
export function detener(id: string) {
  cortes.get(id)?.abort()
}

export function convertir(id: string, paginas: number): Promise<void> {
  if (cortes.has(id)) return Promise.resolve()
  const corte = new AbortController()
  cortes.set(id, corte)
  avisar(id, { paso: 'espera' })
  const tarea = turno.then(async () => {
    try {
      corte.signal.throwIfAborted()
      avisar(id, { paso: 'lista', salteadas: await procesar(id, paginas, corte.signal) })
    } catch (e) {
      avisar(id, corte.signal.aborted ? undefined : { paso: 'falla', mensaje: explicar(e) })
    } finally {
      cortes.delete(id)
    }
  })
  turno = tarea
  return tarea
}

async function procesar(id: string, total: number, corte: AbortSignal): Promise<number[]> {
  avisar(id, { paso: 'preparando' })
  const hechas = new Map((await datos.leerPaginas(id)).map((p) => [p.pagina, p]))
  const pdf = (await datos.leerArchivo(id, 'pdf')) as ArrayBuffer
  const credencial = await pedirCredencial([id, total])
  const abrir = [abrirEnVercel, ...(RESPALDO ? [abrirEnNeon] : [])]
  for (const [i, abrirConversor] of abrir.entries()) {
    try {
      const conversor = await abrirConversor(credencial, pdf, total - hechas.size, corte)
      try {
        return await completar(id, total, hechas, conversor)
      } finally {
        conversor.soltar()
      }
    } catch (e) {
      // Si falla el servidor, sigue el otro desde donde quedó. Si el problema es el PDF o el permiso, no cambia nada.
      if (corte.aborted || i === abrir.length - 1 || !fallaDelServidor(e)) throw e
      console.warn('El conversor principal falló. Sigue el de respaldo.', e)
    }
  }
  throw new Error('No hay dónde convertir.')
}

const fallaDelServidor = (e: unknown) => e instanceof TypeError || (e instanceof Rechazo && (e.estado >= 500 || e.estado === 429 || e.estado === 402))

async function completar(id: string, total: number, hechas: Map<number, datos.PaginaConvertida>, conversor: Conversor): Promise<number[]> {
  const { lento } = conversor
  for (let pagina = 1; pagina <= total; pagina++) {
    if (hechas.has(pagina)) continue
    avisar(id, { paso: 'convirtiendo', hechas: hechas.size, total, lento })
    const convertida: datos.PaginaConvertida = await conversor.convertir(pagina).then(
      ({ musicxml }) => ({ obraId: id, pagina, musicxml }),
      (e: unknown) => {
        if (e instanceof Rechazo && (e.motivo === 'sin_musica' || e.motivo === 'ilegible')) return { obraId: id, pagina, motivo: e.motivo }
        throw e
      },
    )
    await datos.guardarPagina(convertida)
    hechas.set(pagina, convertida)
  }
  avisar(id, { paso: 'convirtiendo', hechas: total, total })
  const enOrden = [...hechas.values()].sort((a, b) => a.pagina - b.pagina)
  const conMusica = enOrden.filter((p) => p.musicxml)
  if (!conMusica.length) {
    await datos.olvidarPaginas(id)
    throw new Error('No se encontró música en este PDF.')
  }
  const { musicxml } = await conversor.juntar(conMusica.map((p) => p.musicxml!))
  interpretar('', new TextEncoder().encode(musicxml)) // Falla si no es una partitura.
  const salteadas = enOrden.filter((p) => p.motivo === 'ilegible').map((p) => p.pagina)
  await datos.guardarConversion(id, musicxml, salteadas, conMusica.map((p) => p.pagina))
  return salteadas
}

/** Una máquina temporal, que recibe el PDF una sola vez. */
async function abrirEnVercel(credencial: string, pdf: ArrayBuffer, faltan: number, corte: AbortSignal): Promise<Conversor> {
  const maquina = await pedir<Maquina>(`${SERVIDOR}/api/maquina`, {
    method: 'POST',
    headers: { authorization: `Bearer ${credencial}`, 'content-type': 'application/json' },
    body: JSON.stringify({ paginas: Math.max(1, faltan) }),
    signal: corte,
  })
  const enMaquina = <T>(ruta: string, method: string, body?: BodyInit) =>
    insistir(() => pedir<T>(maquina.url + ruta, { method, body, headers: { authorization: `Bearer ${maquina.clave}` }, signal: corte }), corte)
  // Si no llega, la máquina se apaga sola.
  const soltar = () => void fetch(`${SERVIDOR}/api/maquina?nombre=${maquina.nombre}`, { method: 'DELETE', keepalive: true }).catch(() => undefined)
  try {
    if (faltan) await enMaquina('/pdf', 'PUT', pdf)
  } catch (e) {
    soltar()
    throw e
  }
  return {
    convertir: (pagina) => enMaquina(`/convertir?pagina=${pagina}`, 'POST'),
    juntar: (paginas) => enMaquina('/juntar', 'POST', JSON.stringify({ paginas })),
    soltar,
  }
}

/** Una función sin memoria entre pedidos: el PDF va con cada página. */
async function abrirEnNeon(credencial: string, pdf: ArrayBuffer, _faltan: number, corte: AbortSignal): Promise<Conversor> {
  const { llave } = await pedirLlave(credencial)
  const enNeon = <T>(ruta: string, body: BodyInit) =>
    insistir(() => pedir<T>(RESPALDO + ruta, { method: 'POST', body, headers: { authorization: `Bearer ${llave}` }, signal: corte }), corte)
  return {
    convertir: (pagina) => enNeon(`/convertir?pagina=${pagina}`, pdf),
    juntar: (paginas) => enNeon('/juntar', JSON.stringify({ paginas })),
    soltar: () => undefined,
    lento: true,
  }
}

async function pedir<T>(url: string, opciones: RequestInit): Promise<T> {
  const respuesta = await fetch(url, opciones)
  const cuerpo = (await respuesta.json().catch(() => ({}))) as T & { motivo?: string; error?: string }
  if (!respuesta.ok) throw new Rechazo(respuesta.status, cuerpo.motivo ?? '', cuerpo.error ?? 'El servidor no respondió bien. Probá de nuevo.')
  return cuerpo
}

/** La conexión de una tablet se corta seguido, y Android la pausa si se cambia de app. */
async function insistir<T>(tarea: () => Promise<T>, corte: AbortSignal, esperas = [2000, 6000, 15000]): Promise<T> {
  for (const espera of esperas) {
    try {
      return await tarea()
    } catch (e) {
      if (corte.aborted || (e instanceof Rechazo && e.estado < 500)) throw e
      await new Promise((listo) => setTimeout(listo, espera))
    }
  }
  return tarea()
}

function explicar(e: unknown): string {
  if (e instanceof TypeError) return 'Se cortó la conexión. Lo que ya se convirtió quedó guardado.'
  return e instanceof Error ? e.message : String(e)
}
