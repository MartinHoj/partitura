import type { Ajustes, Ocultos } from './partes'

export interface Vista {
  ancho: number
  alto: number
  /** Escala del dibujo, en porcentaje. */
  tamano: number
  semitonos: number
  partes?: Ajustes
  ocultos?: Ocultos
  /** Solo estos compases, contados desde 1, en una sola página tan alta como haga falta. */
  tramo?: { desde: number; hasta: number }
}

export type Pedido =
  | { id: number; tipo: 'abrir'; musicxml: string; vista: Vista; compas: string }
  | { id: number; tipo: 'pagina'; pagina: number }
  | { id: number; tipo: 'buscar'; compas: string }

export type Respuesta =
  | { id: number; ok: true; ms: number; paginas?: number; pagina?: number; svg?: string }
  | { id: number; ok: false; error: string }

type SinId<T> = T extends unknown ? Omit<T, 'id'> : never
type Exito = Extract<Respuesta, { ok: true }>

/** Un motor aparte, para armar otra partitura sin cerrar la que se lee. */
export function crearMotor() {
  const worker = new Worker(new URL('./motor.worker.ts', import.meta.url), { type: 'module' })
  const pendientes = new Map<number, { listo: (r: Exito) => void; falla: (e: Error) => void }>()
  let ultimo = 0

  worker.onmessage = ({ data }: MessageEvent<Respuesta>) => {
    const p = pendientes.get(data.id)
    pendientes.delete(data.id)
    if (data.ok) p?.listo(data)
    else p?.falla(new Error(data.error))
  }
  worker.onerror = (e) => {
    for (const p of pendientes.values()) p.falla(new Error(e.message || 'Falló el motor de partituras.'))
    pendientes.clear()
  }

  return {
    pedir(pedido: SinId<Pedido>): Promise<Exito> {
      const id = ++ultimo
      return new Promise((listo, falla) => {
        pendientes.set(id, { listo, falla })
        worker.postMessage({ ...pedido, id })
      })
    },
    cerrar: () => worker.terminate(),
  }
}
type Motor = ReturnType<typeof crearMotor>

/** Cada motor tiene una sola partitura abierta. El segundo existe solo al recorrer una lista. */
let motor = crearMotor()
let otro: Motor | undefined
let adelantada: { musicxml: string; vista: string; abierta: Promise<Exito> } | undefined

/** Arma en el otro motor la partitura que sigue, desde el principio. */
export function adelantar(musicxml: string, vista: Vista) {
  otro ??= crearMotor()
  adelantada = { musicxml, vista: JSON.stringify(vista), abierta: otro.pedir({ tipo: 'abrir', musicxml, vista, compas: '' }) }
  adelantada.abierta.catch(() => undefined) // El error se muestra al abrirla.
}

export function soltarAdelanto() {
  otro?.cerrar()
  otro = adelantada = undefined
}

/** Arma la partitura y dice en qué página quedó el compás pedido. */
export async function abrir(musicxml: string, vista: Vista, compas: string) {
  const lista = !compas && adelantada?.musicxml === musicxml && adelantada.vista === JSON.stringify(vista) ? adelantada.abierta : undefined
  if (lista) {
    [motor, otro] = [otro!, motor]
    adelantada = undefined
  }
  const r = await (lista ?? motor.pedir({ tipo: 'abrir', musicxml, vista, compas }))
  return { paginas: r.paginas!, pagina: r.pagina!, ms: r.ms }
}

export async function dibujar(pagina: number) {
  const r = await motor.pedir({ tipo: 'pagina', pagina })
  return { svg: r.svg!, ms: r.ms }
}

/** En qué página está un compás de la partitura abierta. Cero si no está. */
export const buscarPagina = async (compas: string) => (await motor.pedir({ tipo: 'buscar', compas })).pagina!
