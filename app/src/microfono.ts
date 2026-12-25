import { Oido } from './afinacion'
import { oir, pedirMicrofono, SinMicrofono, soltarMicrofono } from './grabador'

/** Escucha la altura de la voz hasta que se corta. Falla si no hay micrófono, si se desconecta o si se sale de la app. */
export async function seguirAltura(alOir: (hora: number, altura: number | undefined) => void, corte: AbortSignal): Promise<void> {
  const microfono = await pedirMicrofono()
  let audio: AudioContext | undefined
  let dejar: (() => void) | undefined
  let alSalir: (() => void) | undefined
  try {
    corte.throwIfAborted()
    audio = new AudioContext({ latencyHint: 'interactive' })
    await audio.resume()
    const oido = new Oido(audio.sampleRate, alOir)
    dejar = await oir(audio, microfono, (muestras, hora) => oido.sumar(muestras, hora))
    await new Promise<void>((listo, falla) => {
      if (corte.aborted) return listo()
      corte.addEventListener('abort', () => listo())
      alSalir = () => { if (document.visibilityState !== 'visible') listo() }
      document.addEventListener('visibilitychange', alSalir)
      for (const t of microfono.getTracks()) t.addEventListener('ended', () => falla(new SinMicrofono('El micrófono se desconectó.')))
    })
  } finally {
    if (alSalir) document.removeEventListener('visibilitychange', alSalir)
    dejar?.()
    soltarMicrofono(microfono)
    void audio?.close()
  }
}
