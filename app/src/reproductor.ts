import type { Musica } from './musica'

/** Cuánto antes se programa cada nota. Alcanza aunque la tablet se demore dibujando una página. */
const ANTICIPO = 0.6
const CADA = 150
/** La pantalla avisa un poco antes, porque dar vuelta la página lleva su tiempo. */
const AVISO = 0.25

const VOCES = /vo[zc]|sopran|contralt|\balto|tenor|bar[ií]t|\bbajo|\bbass\b|coro|choir|canto|cant|solista/i
/** Una parte cantada se sostiene; un instrumento se apaga, como un piano. */
export const esCantada = (nombre: string) => VOCES.test(nombre)

const ARMONICOS = { cantada: [0, 1, 0.55, 0.28, 0.16, 0.08, 0.05], instrumento: [0, 1, 0.5, 0.32, 0.2, 0.1, 0.08, 0.04] }

interface Opciones {
  partes: { id: string; nombre: string }[]
  /** Qué compás se está por escuchar. Sin compás: terminó. */
  alPasar: (compas: string | undefined) => void
}

/** Toca una partitura con sonidos propios: no descarga nada y anda sin conexión. */
export class Reproductor {
  private readonly audio = new AudioContext({ latencyHint: 'playback' })
  private readonly salida = this.audio.createDynamicsCompressor()
  private readonly partes = new Map<string, { volumen: GainNode; cantada: boolean }>()
  private readonly ondas: Record<keyof typeof ARMONICOS, PeriodicWave>
  private sonando = new Set<{ oscilador: OscillatorNode; envolvente: GainNode }>()
  private reloj?: ReturnType<typeof setInterval>
  private siguiente = 0
  /** A qué hora del audio empezó, y desde qué momento de la obra. */
  private inicio = 0
  private desde = 0
  private velocidad = 1
  private compas?: string

  constructor(private musica: Musica, private readonly opciones: Opciones) {
    const total = this.audio.createGain()
    total.gain.value = 0.32
    this.salida.connect(total).connect(this.audio.destination)
    for (const { id, nombre } of opciones.partes) {
      const volumen = this.audio.createGain()
      volumen.connect(this.salida)
      this.partes.set(id, { volumen, cantada: esCantada(nombre) })
    }
    const onda = (a: number[]) => this.audio.createPeriodicWave(new Float32Array(a.length), new Float32Array(a))
    this.ondas = { cantada: onda(ARMONICOS.cantada), instrumento: onda(ARMONICOS.instrumento) }
  }

  get activo() {
    return this.reloj !== undefined
  }

  /** Segundos de la obra, a la velocidad escrita. */
  get posicion() {
    return this.activo ? Math.max(this.desde, this.desde + (this.audio.currentTime - this.inicio) * this.velocidad) : this.desde
  }

  tocar(desde = this.desde) {
    this.callar()
    void this.audio.resume()
    this.desde = desde >= this.musica.duracion - 0.05 ? 0 : desde
    this.inicio = this.audio.currentTime + 0.12
    // Lo que ya venía sonando en ese punto también se escucha.
    this.siguiente = 0
    this.compas = undefined
    this.reloj = setInterval(() => this.avanzar(), CADA)
    this.avanzar()
  }

  pausar() {
    this.desde = this.posicion
    this.callar()
  }

  irA(compas: string) {
    const lugares = this.musica.recorrido.filter((p) => p.compas === compas)
    // Si se repite, la vez más cercana a lo que se escucha.
    const lugar = lugares.sort((a, b) => Math.abs(a.inicio - this.posicion) - Math.abs(b.inicio - this.posicion))[0]
    if (!lugar) return
    if (this.activo) this.tocar(lugar.inicio)
    else this.desde = lugar.inicio
  }

  /** Cambia la música, por ejemplo de tono, y sigue en el mismo compás. */
  cambiar(musica: Musica) {
    const seguia = this.activo
    const donde = this.enCompas(this.posicion)
    this.pausar()
    this.musica = musica
    const lugar = musica.recorrido.find((p) => p.compas === donde?.compas)
    this.desde = lugar?.inicio ?? 0
    if (seguia) this.tocar()
  }

  /** 1 es la velocidad escrita. */
  cambiarVelocidad(velocidad: number) {
    if (velocidad === this.velocidad) return
    const [seguia, donde] = [this.activo, this.posicion]
    this.velocidad = velocidad
    if (seguia) this.tocar(donde)
  }

  cambiarVolumen(parte: string, volumen: number) {
    this.partes.get(parte)?.volumen.gain.setTargetAtTime(volumen ** 2, this.audio.currentTime, 0.03)
  }

  cerrar() {
    this.callar()
    void this.audio.close()
  }

  private enCompas = (cuando: number) => this.musica.recorrido.findLast((p) => p.inicio <= cuando + 0.001)

  private callar() {
    clearInterval(this.reloj)
    this.reloj = undefined
    const ahora = this.audio.currentTime
    for (const { oscilador, envolvente } of this.sonando) {
      envolvente.gain.cancelScheduledValues(ahora)
      envolvente.gain.setTargetAtTime(0, ahora, 0.02)
      oscilador.stop(ahora + 0.12)
    }
    this.sonando.clear()
  }

  private avanzar() {
    const ahora = this.posicion
    const { sonidos, duracion } = this.musica
    for (; this.siguiente < sonidos.length && sonidos[this.siguiente]!.inicio < ahora + ANTICIPO * this.velocidad; this.siguiente++) {
      const s = sonidos[this.siguiente]!
      const falta = s.inicio + s.duracion - Math.max(ahora, s.inicio)
      if (falta > 0.04) this.sonar(s.parte, s.altura, this.inicio + (Math.max(s.inicio, ahora) - this.desde) / this.velocidad, falta / this.velocidad)
    }
    const compas = this.enCompas(ahora + AVISO * this.velocidad)?.compas
    if (compas !== this.compas) this.opciones.alPasar((this.compas = compas))
    if (ahora >= duracion) {
      this.callar()
      this.desde = 0
      this.opciones.alPasar(undefined)
    }
  }

  private sonar(parte: string, altura: number, cuando: number, dura: number) {
    const p = this.partes.get(parte)
    if (!p) return
    const oscilador = this.audio.createOscillator()
    const envolvente = this.audio.createGain()
    const { gain } = envolvente
    oscilador.setPeriodicWave(p.cantada ? this.ondas.cantada : this.ondas.instrumento)
    oscilador.frequency.value = 440 * 2 ** ((altura - 69) / 12)
    // Una pizca de silencio al final separa las notas repetidas.
    const fin = cuando + Math.max(0.05, dura - 0.03)
    gain.setValueAtTime(0, cuando)
    if (p.cantada) {
      gain.linearRampToValueAtTime(0.5, cuando + 0.035)
    } else {
      gain.linearRampToValueAtTime(0.6, cuando + 0.006)
      // Las graves tardan más en apagarse.
      gain.setTargetAtTime(0.02, cuando + 0.006, 0.9 * 2 ** ((60 - altura) / 24))
    }
    gain.setTargetAtTime(0, fin, 0.035)
    oscilador.connect(envolvente).connect(p.volumen)
    oscilador.start(cuando)
    oscilador.stop(fin + 0.25)
    const nota = { oscilador, envolvente }
    this.sonando.add(nota)
    oscilador.onended = () => {
      this.sonando.delete(nota)
      envolvente.disconnect()
    }
  }
}
