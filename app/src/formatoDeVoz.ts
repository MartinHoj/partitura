import type { Grabacion } from './datos'

/**
 * Cómo se guarda la voz: en trozos de unos 5 segundos que se pueden leer sueltos.
 * AAC pegado cuadro a cuadro (ADTS) es un archivo válido en cualquier momento, sin nada que cerrar al final.
 */
export type Formato = Grabacion['formato']

const CUADRO = 1024
export const MUESTRAS_POR_TROZO = CUADRO * 234
/** Un cuadro se apoya en los anteriores: se leen antes y se descartan. */
const PREVIOS = 3

type Bytes = Uint8Array<ArrayBuffer>

export function cortarCuadros(datos: Bytes): Bytes[] {
  const cuadros: Bytes[] = []
  for (let i = 0; i + 7 <= datos.length;) {
    const largo = ((datos[i + 3]! & 3) << 11) | (datos[i + 4]! << 3) | (datos[i + 5]! >> 5)
    if (datos[i] !== 0xff || largo < 7 || i + largo > datos.length) break
    cuadros.push(datos.subarray(i, i + largo))
    i += largo
  }
  return cuadros
}

export function pegar(partes: Bytes[]): Bytes {
  const todo = new Uint8Array(partes.reduce((n, p) => n + p.length, 0))
  let en = 0
  for (const p of partes) {
    todo.set(p, en)
    en += p.length
  }
  return todo
}

export interface Codificador {
  formato: Formato
  sumar(muestras: Float32Array<ArrayBuffer>): void
  /** Entrega lo que falta. */
  terminar(): Promise<void>
}

/** Cada trozo sale completo, salvo el último. */
export async function crearCodificador(muestreo: number, alTener: (trozo: Bytes) => void, alFallar: () => void): Promise<Codificador> {
  const config = { codec: 'mp4a.40.2', sampleRate: muestreo, numberOfChannels: 1, bitrate: 96_000, aac: { format: 'adts' } } as AudioEncoderConfig
  const puede = typeof AudioEncoder !== 'undefined' && (await AudioEncoder.isConfigSupported(config).catch(() => undefined))?.supported
  return puede ? enAac(config, alTener, alFallar) : enPcm(alTener)
}

function enAac(config: AudioEncoderConfig, alTener: (trozo: Bytes) => void, alFallar: () => void): Codificador {
  let cuadros: Bytes[] = []
  let van = 0
  const soltar = () => {
    if (cuadros.length) alTener(pegar(cuadros))
    cuadros = []
  }
  const codificador = new AudioEncoder({
    output(c) {
      const cuadro = new Uint8Array(c.byteLength)
      c.copyTo(cuadro)
      cuadros.push(cuadro)
      if (cuadros.length === MUESTRAS_POR_TROZO / CUADRO) soltar()
    },
    error: alFallar,
  })
  codificador.configure(config)
  return {
    formato: 'aac',
    sumar(muestras) {
      if (codificador.state !== 'configured') return
      const datos = new AudioData({ format: 'f32', sampleRate: config.sampleRate, numberOfFrames: muestras.length, numberOfChannels: 1, timestamp: Math.round((van / config.sampleRate) * 1e6), data: muestras })
      van += muestras.length
      codificador.encode(datos)
      datos.close()
    },
    async terminar() {
      if (codificador.state === 'configured') await codificador.flush().catch(alFallar)
      if (codificador.state !== 'closed') codificador.close()
      soltar()
    },
  }
}

/** Sin comprimir, donde no se puede otra cosa. Ocupa unas siete veces más. */
function enPcm(alTener: (trozo: Bytes) => void): Codificador {
  let trozo = new Int16Array(MUESTRAS_POR_TROZO)
  let van = 0
  const soltar = () => {
    if (van) alTener(new Uint8Array(trozo.slice(0, van).buffer))
    trozo = new Int16Array(MUESTRAS_POR_TROZO)
    van = 0
  }
  return {
    formato: 'pcm',
    sumar(muestras) {
      for (const m of muestras) {
        trozo[van++] = Math.max(-1, Math.min(1, m)) * 0x7fff
        if (van === MUESTRAS_POR_TROZO) soltar()
      }
    },
    terminar: async () => soltar(),
  }
}

/** Lee un trozo suelto. `anterior` es el que va antes, si hay. */
export async function decodificar(audio: BaseAudioContext, formato: Formato, muestreo: number, trozo: Bytes, anterior?: Bytes): Promise<AudioBuffer> {
  if (formato === 'pcm') {
    const enteros = new Int16Array(trozo.slice().buffer)
    const sonido = audio.createBuffer(1, enteros.length, muestreo)
    sonido.copyToChannel(Float32Array.from(enteros, (n) => n / 0x7fff), 0)
    return sonido
  }
  const previos = anterior ? cortarCuadros(anterior).slice(-PREVIOS) : []
  const leido = await audio.decodeAudioData(pegar([...previos, trozo]).buffer)
  // El navegador lo entrega a la velocidad de la salida, que puede no ser la de la grabación.
  const sobra = Math.round((previos.length * CUADRO * leido.sampleRate) / muestreo)
  const sonido = audio.createBuffer(1, Math.max(1, leido.length - sobra), leido.sampleRate)
  sonido.copyToChannel(leido.getChannelData(0).subarray(sobra), 0)
  return sonido
}

/** Cuántas muestras corre el sonido el compresor de este dispositivo: se guarda un golpe y se mira dónde quedó. */
export async function medirRelleno(audio: BaseAudioContext, muestreo: number): Promise<number> {
  const EN = 6000
  const golpe = Float32Array.from({ length: 16 * CUADRO }, (_, i) => (i < EN ? 0 : Math.sin((i - EN) * 0.4) * Math.exp((EN - i) / 40)))
  const trozos: Bytes[] = []
  const c = await crearCodificador(muestreo, (t) => trozos.push(t), () => undefined)
  if (c.formato === 'pcm') return 0
  for (let i = 0; i < golpe.length; i += CUADRO) c.sumar(golpe.slice(i, i + CUADRO))
  await c.terminar()
  if (!trozos.length) return 0
  const leido = await decodificar(audio, 'aac', muestreo, pegar(trozos))
  const donde = lugarDelPico(leido.getChannelData(0)) * (muestreo / leido.sampleRate)
  return Math.max(0, Math.round(donde - lugarDelPico(golpe)))
}

export function lugarDelPico(x: Float32Array): number {
  let mejor = 0
  for (let i = 1; i < x.length; i++) if (Math.abs(x[i]!) > Math.abs(x[mejor]!)) mejor = i
  return mejor
}

/** El principio de un archivo WAV, para compartir lo que se guardó sin comprimir. */
export function cabeceraWav(bytes: number, muestreo: number): Bytes {
  const v = new DataView(new ArrayBuffer(44))
  const texto = (en: number, t: string) => [...t].forEach((c, i) => v.setUint8(en + i, c.charCodeAt(0)))
  texto(0, 'RIFF')
  v.setUint32(4, 36 + bytes, true)
  texto(8, 'WAVEfmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, muestreo, true)
  v.setUint32(28, muestreo * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  texto(36, 'data')
  v.setUint32(40, bytes, true)
  return new Uint8Array(v.buffer)
}
