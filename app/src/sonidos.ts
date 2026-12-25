import { grabadaPara, pedirGrabada, type Grabada } from './piano'

/** Con qué se reemplaza el piano si no se pudo leer. */
const ARMONICOS = [0, 1, 0.5, 0.32, 0.2, 0.1, 0.08, 0.04]

type Fuente = OscillatorNode | AudioBufferSourceNode

/** Los sonidos de la app: las notas, con un piano grabado, y los golpes del metrónomo. */
export class Sonidos {
  private sonando = new Set<{ fuente: Fuente; envolvente: GainNode }>()
  private turno = 0

  constructor(private readonly audio: AudioContext) {}

  nota(destino: AudioNode, altura: number, cuando: number, dura: number) {
    const lista = grabadaPara(altura)
    if (lista) return this.pulsar(lista, destino, altura, cuando, dura)
    const { turno } = this
    void pedirGrabada(altura).then((grabada) => {
      if (turno === this.turno) this.pulsar(grabada, destino, altura, cuando, dura)
    })
  }

  private pulsar(grabada: Grabada | undefined, destino: AudioNode, altura: number, cuando: number, dura: number) {
    const fin = cuando + Math.max(0.05, dura - 0.02)
    // Si la grabación llegó tarde, entra donde ya tendría que ir.
    const tarde = Math.max(0, this.audio.currentTime - cuando)
    if (cuando + tarde >= fin) return
    const envolvente = this.audio.createGain()
    const { gain } = envolvente
    // Al soltar la tecla, las cuerdas graves tardan más en callarse.
    const suelta = altura < 50 ? 0.09 : 0.05
    if (!grabada) {
      const oscilador = this.audio.createOscillator()
      oscilador.setPeriodicWave(this.audio.createPeriodicWave(new Float32Array(ARMONICOS.length), new Float32Array(ARMONICOS)))
      oscilador.frequency.value = 440 * 2 ** ((altura - 69) / 12)
      gain.setValueAtTime(0, cuando + tarde)
      gain.linearRampToValueAtTime(0.6, cuando + tarde + 0.006)
      gain.setTargetAtTime(0.02, cuando + tarde + 0.006, 0.9 * 2 ** ((60 - altura) / 24))
      gain.setTargetAtTime(0, fin, suelta)
      return this.encender(oscilador, envolvente, destino, cuando + tarde, fin + suelta * 6)
    }
    const fuente = this.audio.createBufferSource()
    fuente.buffer = grabada.sonido
    fuente.playbackRate.value = 2 ** ((altura - grabada.altura) / 12)
    gain.setTargetAtTime(0, fin, suelta)
    this.encender(fuente, envolvente, destino, cuando + tarde, fin + suelta * 6, grabada.desde + tarde * fuente.playbackRate.value)
  }

  /** Un golpe seco de metrónomo. El primero del compás es más agudo. */
  golpe(destino: AudioNode, cuando: number, fuerte: boolean) {
    if (cuando < this.audio.currentTime - 0.02) return
    const oscilador = this.audio.createOscillator()
    const envolvente = this.audio.createGain()
    oscilador.type = 'triangle'
    oscilador.frequency.value = fuerte ? 1760 : 1175
    envolvente.gain.setValueAtTime(0, cuando)
    envolvente.gain.linearRampToValueAtTime(fuerte ? 1 : 0.7, cuando + 0.002)
    envolvente.gain.setTargetAtTime(0, cuando + 0.012, 0.012)
    this.encender(oscilador, envolvente, destino, cuando, cuando + 0.1)
  }

  /** Corta lo que suena y lo que estaba programado. */
  callar() {
    this.turno++
    const ahora = this.audio.currentTime
    for (const { fuente, envolvente } of this.sonando) {
      envolvente.gain.cancelScheduledValues(ahora)
      envolvente.gain.setTargetAtTime(0, ahora, 0.02)
      fuente.stop(ahora + 0.12)
    }
    this.sonando.clear()
  }

  private encender(fuente: Fuente, envolvente: GainNode, destino: AudioNode, desde: number, hasta: number, salto?: number) {
    fuente.connect(envolvente).connect(destino)
    if (salto === undefined) fuente.start(desde)
    else (fuente as AudioBufferSourceNode).start(desde, salto)
    fuente.stop(hasta)
    const nota = { fuente, envolvente }
    this.sonando.add(nota)
    fuente.onended = () => {
      this.sonando.delete(nota)
      envolvente.disconnect()
    }
  }
}

const SOSTENIDA = 3

/** Da notas sueltas. Se prepara antes, para que suene apenas se toca, y mientras tanto no gasta batería. */
export class Diapason {
  private readonly audio = new AudioContext({ latencyHint: 'interactive' })
  private readonly sonidos = new Sonidos(this.audio)
  private reloj?: ReturnType<typeof setTimeout>
  private cerrado = false
  private turno = 0

  constructor() {
    void this.audio.suspend()
  }

  async dar(alturas: number[]) {
    clearTimeout(this.reloj)
    this.sonidos.callar()
    const turno = ++this.turno
    await Promise.all([this.audio.resume(), ...alturas.map(pedirGrabada)])
    if (this.cerrado || turno !== this.turno) return
    // Un acorde suma varias notas: sin bajarlo, satura.
    const salida = this.audio.createGain()
    salida.gain.value = 1.3 / Math.max(1, alturas.length) ** 0.7
    salida.connect(this.audio.destination)
    for (const a of alturas) this.sonidos.nota(salida, a, this.audio.currentTime + 0.01, SOSTENIDA)
    this.reloj = setTimeout(() => void this.audio.suspend(), (SOSTENIDA + 0.6) * 1000)
  }

  cerrar() {
    this.cerrado = true
    clearTimeout(this.reloj)
    void this.audio.close()
  }
}
