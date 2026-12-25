import type { Cuenta } from './datos'
import type { Musica, Pasada } from './musica'
import { pedirGrabada } from './piano'
import { Sonidos } from './sonidos'

/** Cuánto antes se programa cada nota. Alcanza aunque la tablet se demore dibujando una página. */
const ANTICIPO = 0.6
const CADA = 150
/** La pantalla avisa un poco antes, porque dar vuelta la página lleva su tiempo. */
const AVISO = 0.25

/** Con el metrónomo apagado, la cuenta previa se escucha igual. */
const VOLUMEN_DE_CUENTA = 0.7

/** Los compases de un tramo, contados desde 1, del primero al último. */
export type Tramo = [number, number]

/**
 * Dónde suena un tramo dentro del recorrido. Si pasa por una repetición escrita, se toma el camino más corto:
 * hasta la primera vez que suena el último compás. Lo que está oculto no cuenta.
 */
export function ubicarTramo(recorrido: Pasada[], tramo: Tramo): { desde: number; hasta: number } | undefined {
  const numeros = recorrido.map((p) => Number(p.compas.slice(1)))
  const dentro = numeros.filter((n) => n >= tramo[0] && n <= tramo[1])
  if (!dentro.length) return undefined
  const [primero, ultimo] = [Math.min(...dentro), Math.max(...dentro)]
  const fin = numeros.indexOf(ultimo, numeros.indexOf(primero))
  if (fin < 0) return undefined
  const desde = recorrido[numeros.lastIndexOf(primero, fin)]!.inicio
  const hasta = recorrido[fin]!.inicio + recorrido[fin]!.duracion
  return hasta - desde > 0.1 ? { desde, hasta } : undefined
}

/** Un pedazo de la obra que suena de corrido. Al repetir, la vuelta que sigue se programa antes de que termine la actual. */
interface Vuelta {
  /** A qué hora del audio empieza, con su cuenta previa. */
  empieza: number
  /** A qué hora suena la primera nota. */
  inicio: number
  /** Qué parte de la obra: en segundos, a la velocidad escrita. */
  desde: number
  hasta: number
  /** Cuántas notas y golpes ya se programaron. */
  notas: number
  golpes: number
}

/** Algo más que suena con la música, como una voz grabada. */
export interface Acompanante {
  /** A qué hora del audio suena un lugar de la obra. Se llama al empezar y cada vez que se salta. */
  empezar: (hora: number, lugar: number) => void
  callar: () => void
}

interface Opciones {
  partes: { id: string }[]
  /** Qué compás se está por escuchar. Sin compás: terminó. */
  alPasar: (compas: string | undefined) => void
}

/** Toca una partitura entera o un tramo que se repite. */
export class Reproductor {
  readonly audio = new AudioContext({ latencyHint: 'playback' })
  acompanante?: Acompanante
  private readonly sonidos = new Sonidos(this.audio)
  private readonly salida = this.audio.createDynamicsCompressor()
  private readonly conjunto = this.audio.createGain()
  private readonly partes = new Map<string, GainNode>()
  private readonly metronomo = this.audio.createGain()
  private readonly previa = this.audio.createGain()
  /** Cuando ya se leyeron las notas del piano que va a usar. */
  listo: Promise<unknown>
  private reloj?: ReturnType<typeof setInterval>
  private vueltas: Vuelta[] = []
  /** Desde dónde sigue cuando no suena. */
  private desde = 0
  private tramo?: Tramo
  /** Si suena solo una parte de la obra, y una sola vez. */
  private limites?: { desde: number; hasta: number }
  private cuenta: Cuenta = 'no'
  private velocidad = 1
  private compas?: string

  constructor(private musica: Musica, private readonly opciones: Opciones) {
    const notas = this.audio.createGain()
    notas.gain.value = 0.5
    this.salida.connect(this.conjunto).connect(notas).connect(this.audio.destination)
    // Los golpes no pasan por el compresor: si no, cada uno bajaría la música.
    const golpes = this.audio.createGain()
    golpes.gain.value = 0.32
    golpes.connect(this.audio.destination)
    this.metronomo.connect(golpes)
    this.previa.connect(golpes)
    this.cambiarMetronomo(0)
    for (const { id } of opciones.partes) {
      const volumen = this.audio.createGain()
      volumen.connect(this.salida)
      this.partes.set(id, volumen)
    }
    this.listo = this.leerNotas()
  }

  get activo() {
    return this.reloj !== undefined
  }

  /** Segundos de la obra, a la velocidad escrita. */
  get posicion() {
    return this.activo ? this.lugarEn(this.audio.currentTime) : this.desde
  }

  /** A qué hora del audio sonó la primera nota, sin contar la cuenta previa. */
  get comienzo() {
    return this.vueltas[0]?.inicio
  }

  private get final() {
    return this.limites?.hasta ?? this.musica.duracion
  }

  private get principio() {
    return this.limites?.desde ?? 0
  }

  /** `contando`: empieza el compás de nuevo, con su cuenta previa si se eligió. */
  tocar(desde = this.desde, contando = false) {
    this.callar()
    void this.audio.resume()
    const bucle = this.bucle
    let lugar = desde >= this.final - 0.05 ? this.principio : Math.max(desde, this.principio)
    if (bucle && (lugar < bucle.desde - 0.001 || lugar >= bucle.hasta - 0.05)) lugar = bucle.desde
    const contar = contando && this.cuenta !== 'no'
    this.desde = contar ? (this.enCompas(lugar)?.inicio ?? 0) : lugar
    this.compas = undefined
    this.sumarVuelta(this.audio.currentTime + 0.12, this.desde, contar)
    this.reloj = setInterval(() => this.avanzar(), CADA)
    this.avanzar()
  }

  pausar() {
    this.desde = this.posicion
    this.callar()
  }

  irA(compas: string) {
    const bucle = this.bucle
    const lugares = this.musica.recorrido.filter((p) => p.compas === compas)
    const adentro = lugares.filter((p) => bucle && p.inicio >= bucle.desde - 0.001 && p.inicio < bucle.hasta - 0.001)
    const lugar = this.masCerca(adentro.length ? adentro : lugares)
    if (!lugar) return
    if (this.activo) this.tocar(lugar.inicio)
    else this.desde = lugar.inicio
  }

  /** Repite un tramo hasta que se lo saque. Lo que suena sigue sonando. */
  repetir(tramo: Tramo | undefined) {
    if (`${tramo}` === `${this.tramo}`) return
    this.tramo = tramo
    if (!this.activo) return
    const [vuelta, otra] = this.vueltas
    if (!tramo && !otra) vuelta!.hasta = this.final
    else this.seguir()
  }

  /** Toca de un segundo a otro de la obra y termina. */
  limitar(desde: number, hasta: number) {
    this.limites = { desde, hasta }
    this.desde = desde
  }

  /** Pasa a un segundo de la obra. */
  saltar(lugar: number) {
    if (this.activo) this.tocar(lugar)
    else this.desde = lugar
  }

  contar(cuenta: Cuenta) {
    this.cuenta = cuenta
  }

  /** Cambia la música, por ejemplo de tono, y sigue en el mismo compás. */
  cambiar(musica: Musica) {
    const [seguia, contando] = [this.activo, this.contando]
    this.pausar()
    const compas = this.enCompas(this.desde)?.compas
    this.musica = musica
    this.listo = this.leerNotas()
    this.desde = this.masCerca(musica.recorrido.filter((p) => p.compas === compas))?.inicio ?? 0
    if (seguia) this.tocar(this.desde, contando)
  }

  /** 1 es la velocidad escrita. */
  cambiarVelocidad(velocidad: number) {
    if (velocidad === this.velocidad) return
    const [donde, contando] = [this.posicion, this.contando]
    this.velocidad = velocidad
    if (this.activo) this.tocar(donde, contando)
  }

  cambiarVolumen(parte: string, volumen: number) {
    this.partes.get(parte)?.gain.setTargetAtTime(volumen ** 2, this.audio.currentTime, 0.03)
  }

  /** El volumen de todas las partes juntas. */
  cambiarConjunto(volumen: number) {
    this.conjunto.gain.setTargetAtTime(volumen ** 2, this.audio.currentTime, 0.03)
  }

  cambiarMetronomo(volumen: number) {
    this.metronomo.gain.setTargetAtTime(volumen ** 2, this.audio.currentTime, 0.03)
    this.previa.gain.setTargetAtTime((volumen || VOLUMEN_DE_CUENTA) ** 2, this.audio.currentTime, 0.03)
  }

  cerrar() {
    this.callar()
    void this.audio.close()
  }

  /** Un compás que se repite suena varias veces: la más cercana a lo que se escucha. */
  private masCerca = (lugares: Pasada[]) => lugares.toSorted((a, b) => Math.abs(a.inicio - this.posicion) - Math.abs(b.inicio - this.posicion))[0]

  private enCompas = (cuando: number) => this.musica.recorrido.findLast((p) => p.inicio <= cuando + 0.001)

  private get bucle() {
    return this.tramo && ubicarTramo(this.musica.recorrido, this.tramo)
  }

  private vueltaEn = (hora: number) => this.vueltas.findLast((v) => v.empieza <= hora) ?? this.vueltas[0]!

  /** Qué parte de la obra suena a una hora del audio. Durante la cuenta previa, el comienzo de lo que viene. */
  private lugarEn(hora: number) {
    const v = this.vueltaEn(hora)
    return Math.min(v.hasta, Math.max(v.desde, v.desde + (hora - v.inicio) * this.velocidad))
  }

  /** Si todavía suena la cuenta previa. */
  private get contando() {
    if (!this.activo) return false
    const v = this.vueltaEn(this.audio.currentTime)
    return v.inicio > v.empieza && this.audio.currentTime < v.inicio
  }

  private seguir() {
    this.tocar(this.posicion, this.contando)
  }

  private sumarVuelta(empieza: number, desde: number, contar: boolean) {
    const compas = contar ? this.enCompas(desde) : undefined
    const golpes = compas ? compas.golpes + compas.faltan : 0
    const cada = (compas?.golpe ?? 0) / this.velocidad
    for (let k = 0; k < golpes - 0.01; k++) this.sonidos.golpe(this.previa, empieza + k * cada, k % compas!.golpes === 0)
    this.vueltas.push({ empieza, inicio: empieza + golpes * cada, desde, hasta: this.bucle?.hasta ?? this.final, notas: 0, golpes: 0 })
    this.acompanante?.empezar(empieza + golpes * cada, desde)
  }

  private leerNotas() {
    return Promise.all([...new Set(this.musica.sonidos.map((s) => s.altura))].map(pedirGrabada))
  }

  private callar() {
    clearInterval(this.reloj)
    this.reloj = undefined
    this.vueltas = []
    this.sonidos.callar()
    this.acompanante?.callar()
  }

  private avanzar() {
    const ahora = this.audio.currentTime
    for (;;) {
      const v = this.vueltas.at(-1)!
      this.programar(v, ahora)
      const fin = v.inicio + (v.hasta - v.desde) / this.velocidad
      const bucle = this.bucle
      if (!bucle || fin > ahora + ANTICIPO) break
      this.sumarVuelta(fin, bucle.desde, this.cuenta === 'todas')
    }
    while (this.vueltas.length > 1 && this.vueltas[1]!.empieza <= ahora) this.vueltas.shift()

    const compas = this.enCompas(Math.min(this.lugarEn(ahora + AVISO), this.vueltaEn(ahora + AVISO).hasta - 0.01))?.compas
    if (compas !== this.compas) this.opciones.alPasar((this.compas = compas))
    if (this.posicion >= this.final && !this.bucle) {
      this.callar()
      this.desde = this.principio
      this.opciones.alPasar(undefined)
    }
  }

  /** Programa lo que falta de una vuelta, hasta donde alcanza el anticipo. */
  private programar(v: Vuelta, ahora: number) {
    const { sonidos, pulsos } = this.musica
    const lugar = Math.max(v.desde, v.desde + (ahora - v.inicio) * this.velocidad)
    const tope = Math.min(v.hasta, v.desde + (ahora + ANTICIPO - v.inicio) * this.velocidad)
    const hora = (donde: number) => v.inicio + (donde - v.desde) / this.velocidad
    for (; v.notas < sonidos.length && sonidos[v.notas]!.inicio < tope - 0.001; v.notas++) {
      const s = sonidos[v.notas]!
      // Lo que ya venía sonando también se escucha, y lo que pasa del final de la vuelta se corta.
      const inicio = Math.max(lugar, s.inicio)
      const falta = Math.min(v.hasta, s.inicio + s.duracion) - inicio
      const parte = this.partes.get(s.parte)
      if (parte && falta > 0.04) this.sonidos.nota(parte, s.altura, hora(inicio), falta / this.velocidad)
    }
    for (; v.golpes < pulsos.length && pulsos[v.golpes]!.inicio < tope - 0.001; v.golpes++) {
      const p = pulsos[v.golpes]!
      if (p.inicio > lugar - 0.02) this.sonidos.golpe(this.metronomo, hora(p.inicio), p.fuerte)
    }
  }
}
