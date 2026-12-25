import { oir } from './grabador'

/**
 * Lo que se graba llega más tarde que lo que suena, y cuánto depende de la tablet.
 * Para medirlo suenan unos golpes y se mira cuándo los oyó el micrófono.
 */
export interface Atraso {
  segundos: number
  /** Cuánto cambió entre un golpe y otro, en segundos. */
  variacion: number
}

export type PorDonde = 'parlante' | 'cable' | 'bluetooth'

const GOLPES = 12
const CADA = 0.8
/** Más que esto no se espera un golpe. */
const MAXIMO = 0.7
const MIN_OIDOS = 7
const VARIACION_ACEPTADA = 0.02
/** Si no se midió, lo que suele tardar el micrófono. */
const SIN_MEDIR = 0.04

const leerTodos = (): Partial<Record<PorDonde, Atraso>> => {
  try {
    return JSON.parse(localStorage.getItem('atraso') ?? '{}') as Partial<Record<PorDonde, Atraso>>
  } catch {
    return {}
  }
}

/** Lo medido con esa salida o, si falta, con otra: la mayor parte del atraso es de la tablet. */
export function leerAtraso(porDonde: PorDonde): Atraso | undefined {
  const todos = leerTodos()
  return todos[porDonde] ?? (porDonde === 'bluetooth' ? undefined : todos.cable ?? todos.parlante)
}

export const guardarAtraso = (porDonde: PorDonde, a: Atraso) => localStorage.setItem('atraso', JSON.stringify({ ...leerTodos(), [porDonde]: a }))

export const estimarAtraso = (audio: AudioContext): number => audio.baseLatency + (audio.outputLatency || 0) + SIN_MEDIR

/** Un silbido corto que sube: se distingue de cualquier ruido de la sala. */
export const crearGolpe = (muestreo: number) => Float32Array.from({ length: Math.round(muestreo * 0.03) }, (_, i) => {
  const t = i / muestreo
  return Math.sin(2 * Math.PI * (1200 + (2800 * t) / 0.06) * t) * Math.sin((Math.PI * t) / 0.03) ** 2
})

/** Busca cada golpe en lo grabado. `horas` y el resultado, en segundos desde la primera muestra. Sin resultado: no se oyó bien. */
export function analizar(grabado: Float32Array, muestreo: number, horas: number[], golpe = crearGolpe(muestreo)): Atraso | undefined {
  // A la mitad de definición alcanza, y tarda la cuarta parte.
  const mitad = (x: Float32Array) => Float32Array.from({ length: x.length >> 1 }, (_, i) => (x[2 * i]! + x[2 * i + 1]!) / 2)
  const [sala, busca, ritmo] = [mitad(grabado), mitad(golpe), muestreo / 2]
  const fuerza = Math.hypot(...busca)
  const oidos: number[] = []
  for (const hora of horas) {
    const desde = Math.round(hora * ritmo)
    const parecidos = new Float32Array(Math.round(MAXIMO * ritmo))
    let mejor = 0
    for (let k = 0; k < parecidos.length; k++) {
      let suma = 0
      let energia = 0
      for (let i = 0; i < busca.length; i++) {
        const x = sala[desde + k + i] ?? 0
        suma += x * busca[i]!
        energia += x * x
      }
      // De 0 a 1: cuánto se parece, sin que importe el volumen.
      parecidos[k] = energia > 1e-7 ? Math.abs(suma) / (fuerza * Math.sqrt(energia)) : 0
      if (parecidos[k]! > parecidos[mejor]!) mejor = k
    }
    if (parecidos[mejor]! < 0.35) continue
    // El eco de la sala puede parecerse más que el golpe: vale el primero que se le acerca.
    oidos.push(parecidos.findIndex((p) => p > parecidos[mejor]! * 0.9) / ritmo)
  }
  oidos.sort((a, b) => a - b)
  if (oidos.length < Math.min(MIN_OIDOS, horas.length)) return undefined
  const lugar = (p: number) => oidos[Math.round((oidos.length - 1) * p)]!
  const variacion = lugar(0.9) - lugar(0.1)
  return variacion <= VARIACION_ACEPTADA ? { segundos: lugar(0.5), variacion } : undefined
}

/** Tarda unos diez segundos. `alAvanzar` va de 0 a 1. */
export async function medirAtraso(microfono: MediaStream, alAvanzar: (parte: number) => void, corte: AbortSignal): Promise<Atraso | undefined> {
  // Tiene que ser igual al del reproductor: el atraso depende de eso.
  const audio = new AudioContext({ latencyHint: 'playback' })
  try {
    await audio.resume()
    const bloques: Float32Array[] = []
    let primera: number | undefined
    const dejar = await oir(audio, microfono, (muestras, hora) => {
      primera ??= hora
      bloques.push(muestras)
    })
    const golpe = crearGolpe(audio.sampleRate)
    const sonido = audio.createBuffer(1, golpe.length, audio.sampleRate)
    sonido.copyToChannel(golpe, 0)
    const empieza = audio.currentTime + 0.8
    const horas = Array.from({ length: GOLPES }, (_, i) => empieza + i * CADA)
    for (const hora of horas) {
      const fuente = audio.createBufferSource()
      fuente.buffer = sonido
      fuente.connect(audio.destination)
      fuente.start(hora)
    }
    const fin = horas.at(-1)! + MAXIMO + 0.2
    while (audio.currentTime < fin) {
      corte.throwIfAborted()
      if (audio.state !== 'running') return undefined // Se salió de la app.
      alAvanzar(Math.min(1, Math.max(0, audio.currentTime - empieza) / (fin - empieza)))
      await new Promise((listo) => setTimeout(listo, 200))
    }
    dejar()
    const grabado = new Float32Array(bloques.length * 1024)
    bloques.forEach((b, i) => grabado.set(b, i * 1024))
    return analizar(grabado, audio.sampleRate, horas.map((h) => h - primera!), golpe)
  } finally {
    void audio.close()
  }
}

/** Lo último que se corrió a mano sirve de comienzo para la grabación que sigue. */
export const leerAjuste = (): number => Number(localStorage.getItem('ajusteDeVoz')) || 0
export const guardarAjuste = (segundos: number) => localStorage.setItem('ajusteDeVoz', String(segundos))
