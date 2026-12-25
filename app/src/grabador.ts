/** Toma el micrófono con el mismo reloj que hace sonar la música: así se sabe a qué hora entró cada muestra. */

/** Los filtros para llamadas deforman la voz cantada. */
const SIN_FILTROS = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 }

const CAPTADOR = `registerProcessor('captador', class extends AudioWorkletProcessor {
  constructor() { super(); this.bloque = new Float32Array(1024); this.van = 0 }
  process([entrada]) {
    if (!this.van) this.cuadro = currentFrame
    if (entrada[0]) this.bloque.set(entrada[0], this.van)
    this.van += 128
    if (this.van === 1024) {
      this.port.postMessage({ cuadro: this.cuadro, muestras: this.bloque }, [this.bloque.buffer])
      this.bloque = new Float32Array(1024)
      this.van = 0
    }
    return true
  }
})`

export class SinMicrofono extends Error {
  constructor(mensaje: string, readonly porPermiso = false) {
    super(mensaje)
  }
}

export async function pedirMicrofono(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: SIN_FILTROS })
  } catch (e) {
    const nombre = e instanceof DOMException ? e.name : ''
    if (nombre === 'NotAllowedError') throw new SinMicrofono('Partitura no tiene permiso para usar el micrófono.', true)
    if (nombre === 'NotFoundError') throw new SinMicrofono('No se encuentra ningún micrófono.')
    throw new SinMicrofono('No se pudo usar el micrófono. Puede que lo esté usando otra app.')
  }
}

export const soltarMicrofono = (m: MediaStream) => m.getTracks().forEach((t) => t.stop())

/** `alOir` recibe las muestras y a qué hora del audio entró la primera. Devuelve cómo dejar de oír. */
export async function oir(audio: AudioContext, microfono: MediaStream, alOir: (muestras: Float32Array<ArrayBuffer>, hora: number) => void): Promise<() => void> {
  const url = URL.createObjectURL(new Blob([CAPTADOR], { type: 'text/javascript' }))
  await audio.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url))
  const entrada = audio.createMediaStreamSource(microfono)
  const captador = new AudioWorkletNode(audio, 'captador')
  const mudo = audio.createGain()
  mudo.gain.value = 0
  captador.port.onmessage = ({ data }: MessageEvent<{ cuadro: number; muestras: Float32Array<ArrayBuffer> }>) => alOir(data.muestras, data.cuadro / audio.sampleRate)
  // Lo que no llega a la salida, el navegador no lo procesa.
  entrada.connect(captador).connect(mudo).connect(audio.destination)
  return () => {
    captador.port.onmessage = null
    entrada.disconnect()
    captador.disconnect()
    mudo.disconnect()
  }
}
