import type { Grabacion } from './datos'
import { decodificar, MUESTRAS_POR_TROZO } from './formatoDeVoz'
import type { Acompanante } from './reproductor'

const pausa = (ms: number) => new Promise((listo) => setTimeout(listo, ms))

/** Lo que hay que sumarle a una hora de la obra para encontrarla en la grabación, en segundos. */
const corrida = (g: Grabacion) => g.antes + g.atraso + g.ajuste

/** En qué segundo de la grabación está lo que se cantó en un lugar de la obra. */
export const segundoDe = (g: Grabacion, lugar: number) => corrida(g) + (lugar - (g.musica?.desde ?? 0)) / (g.musica?.velocidad ?? 1)

/** Al revés: qué lugar de la obra se cantaba en ese segundo de la grabación. */
export const lugarDe = (g: Grabacion, segundo: number) => (g.musica?.desde ?? 0) + (segundo - corrida(g)) * (g.musica?.velocidad ?? 1)

/** De qué lugar a qué lugar de la obra hay voz. */
export function alcance(g: Grabacion): { desde: number; hasta: number } {
  const desde = g.musica?.desde ?? 0
  return { desde, hasta: desde + Math.max(0.2, g.duracion - corrida(g)) * (g.musica?.velocidad ?? 1) }
}

/** Una voz grabada que suena en su lugar de la música. Lee de a un trozo: una grabación larga no entra en la memoria. */
export class Voz implements Acompanante {
  private readonly volumen: GainNode
  private pasada?: GainNode
  private fuentes: AudioBufferSourceNode[] = []
  private listos = new Map<number, Promise<AudioBuffer | undefined>>()
  private turno = 0

  constructor(private readonly audio: AudioContext, public grabacion: Grabacion, private readonly leer: (n: number) => Promise<Uint8Array<ArrayBuffer> | undefined>) {
    this.volumen = audio.createGain()
    this.volumen.connect(audio.destination)
  }

  /** De 0 a 1. Sin el volumen automático del micrófono, la voz queda baja: se sube hasta donde da. */
  cambiarVolumen(v: number) {
    const sube = Math.min(12, 0.8 / Math.max(0.01, this.grabacion.pico))
    this.volumen.gain.setTargetAtTime(v ** 2 * sube, this.audio.currentTime, 0.03)
  }

  /** Deja leído el trozo de ese lugar, para que la voz entre a tiempo. */
  async preparar(lugar: number) {
    await this.trozo(this.cual(segundoDe(this.grabacion, lugar)))
  }

  empezar(hora: number, lugar: number) {
    this.callar()
    this.pasada = this.audio.createGain()
    this.pasada.connect(this.volumen)
    void this.seguir(this.turno, this.pasada, hora, segundoDe(this.grabacion, lugar))
  }

  callar() {
    this.turno++
    const ahora = this.audio.currentTime
    this.pasada?.gain.setTargetAtTime(0, ahora, 0.01)
    for (const f of this.fuentes) f.stop(ahora + 0.06)
    this.fuentes = []
    this.pasada = undefined
  }

  private get dura() {
    return MUESTRAS_POR_TROZO / this.grabacion.muestreo
  }

  private get relleno() {
    return this.grabacion.relleno / this.grabacion.muestreo
  }

  private cual = (segundo: number) => Math.max(0, Math.floor((segundo + this.relleno) / this.dura))

  private async seguir(turno: number, destino: GainNode, hora: number, segundo: number) {
    // Todas las uniones caen en la misma fracción de muestra: si no, se oye un chasquido.
    const cero = Math.round((hora - segundo - this.relleno) * this.audio.sampleRate) / this.audio.sampleRate
    for (let n = this.cual(segundo); ; n++) {
      const inicio = cero + n * this.dura
      while (inicio - this.audio.currentTime > this.dura) {
        await pausa(400)
        if (turno !== this.turno) return
      }
      const sonido = await this.trozo(n)
      if (turno !== this.turno || !sonido) return
      const salto = Math.max(0, Math.max(hora, this.audio.currentTime + 0.01) - inicio)
      if (salto >= sonido.duration) continue
      const fuente = this.audio.createBufferSource()
      fuente.buffer = sonido
      fuente.connect(destino)
      fuente.start(inicio + salto, salto)
      this.fuentes.push(fuente)
      fuente.onended = () => { this.fuentes = this.fuentes.filter((f) => f !== fuente) }
    }
  }

  private trozo(n: number): Promise<AudioBuffer | undefined> {
    const hecho = this.listos.get(n) ?? this.abrir(n)
    this.listos.delete(n)
    this.listos.set(n, hecho)
    if (this.listos.size > 4) this.listos.delete(this.listos.keys().next().value!)
    return hecho
  }

  private async abrir(n: number): Promise<AudioBuffer | undefined> {
    const { formato, muestreo } = this.grabacion
    const [trozo, anterior] = await Promise.all([this.leer(n), n && formato === 'aac' ? this.leer(n - 1) : undefined])
    return trozo && decodificar(this.audio, formato, muestreo, trozo, anterior)
  }
}
