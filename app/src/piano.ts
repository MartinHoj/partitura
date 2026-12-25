/** Un piano de verdad, grabado nota por nota. Viene con la app, así que suena sin conexión. */

/** Hay una grabación cada tres semitonos. Las del medio salen de la más cercana, un semitono más rápida o más lenta. */
const CADA = 3
const MAS_GRAVE = 21
const MAS_AGUDA = 108
const MUESTREO = 48_000

export interface Grabada {
  sonido: AudioBuffer
  /** En qué segundo se oye el martillo. Según el navegador, el formato agrega un silencio antes. */
  desde: number
  /** Qué nota es, como en MIDI. */
  altura: number
}

const listas = new Map<number, Grabada>()
const pedidas = new Map<number, Promise<Grabada | undefined>>()

export const cercana = (altura: number) => Math.min(MAS_AGUDA, Math.max(MAS_GRAVE, Math.round(altura / CADA) * CADA))

/** La grabación para una nota, si ya se leyó. */
export const grabadaPara = (altura: number) => listas.get(cercana(altura))

/** Lee la grabación para una nota. Sin resultado, no se pudo: la próxima vez se intenta de nuevo. */
export function pedirGrabada(altura: number): Promise<Grabada | undefined> {
  const cual = cercana(altura)
  const pedida = pedidas.get(cual) ?? leer(cual).catch(() => void pedidas.delete(cual))
  pedidas.set(cual, pedida)
  return pedida
}

async function leer(altura: number): Promise<Grabada> {
  const respuesta = await fetch(`piano/${altura}.m4a`)
  if (!respuesta.ok) throw new Error(`Falta la nota ${altura} del piano.`)
  const sonido = await new OfflineAudioContext(1, 1, MUESTREO).decodeAudioData(await respuesta.arrayBuffer())
  const grabada = { sonido, desde: arranque(sonido.getChannelData(0)) / sonido.sampleRate, altura }
  listas.set(altura, grabada)
  return grabada
}

/** La primera muestra que se oye. */
export function arranque(muestras: Float32Array): number {
  let pico = 0
  for (const x of muestras) pico = Math.max(pico, Math.abs(x))
  return Math.max(0, muestras.findIndex((x) => Math.abs(x) > pico * 0.01))
}
