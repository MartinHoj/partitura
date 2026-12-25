import { estimarAtraso, leerAjuste, leerAtraso, type PorDonde } from './atraso'
import * as datos from './datos'
import type { Grabacion, Lectura } from './datos'
import { cabeceraWav, cortarCuadros, crearCodificador, medirRelleno, MUESTRAS_POR_TROZO, pegar, type Codificador } from './formatoDeVoz'
import { oir, soltarMicrofono } from './grabador'
import type { Musica } from './musica'
import type { Parte } from './partes'
import { Reproductor, ubicarTramo } from './reproductor'
import { segundoDe } from './voz'

/** Después de la última nota se sigue grabando un poco: la voz no corta justo. */
const COLA = 1.2
/** Menos que esto es un toque sin querer. */
const MINIMO = 1
const MIN_LIBRE = 30_000_000

/** Para una obra que solo tiene PDF: no suena nada, y dura lo que haga falta. */
export const sinMusica = (duracion = Infinity): Musica => ({ sonidos: [], recorrido: [], pulsos: [], pulso: 60, duracion })

export interface Acompanamiento { musica: Musica; partes: Parte[]; compas: string }

interface Opciones {
  obraId: string
  lectura: Lectura
  acompanamiento?: Acompanamiento
  microfono: MediaStream
  porDonde?: PorDonde
  alPasar: (compas: string | undefined) => void
  alEmpezar: () => void
  /** Sin grabación: fue muy corta. Con motivo: se cortó sola. */
  alTerminar: (g: Grabacion | undefined, motivo?: string) => void
}

export async function hayLugar(): Promise<boolean> {
  const { quota, usage } = (await navigator.storage?.estimate?.().catch(() => undefined)) ?? {}
  return quota === undefined || usage === undefined || quota - usage > MIN_LIBRE
}

/** Graba la voz mientras suena la música. Empieza al crearla. */
export class Toma {
  segundos = 0
  /** Cuánto se oye ahora, de 0 a 1. */
  nivel = 0
  private readonly reproductor: Reproductor
  private readonly grabacion: Grabacion
  private codificador?: Codificador
  private dejar?: () => void
  private guardando: Promise<void> = Promise.resolve()
  private trozos = 0
  private lleno = false
  private captando = false
  private seOye?: () => void
  private motivo?: string
  private fin?: Promise<void>

  constructor(private readonly o: Opciones) {
    const { acompanamiento: a, lectura } = o
    const { sonido = {} } = lectura
    const musica = a?.musica ?? sinMusica()
    const r = new Reproductor(musica, { partes: a?.partes ?? [], alPasar: (c) => (c ? o.alPasar(c) : a && void this.terminar(COLA)) })
    this.reproductor = r
    const velocidad = a && sonido.pulso ? sonido.pulso / musica.pulso : 1
    const tramo = a && sonido.tramo ? ubicarTramo(musica.recorrido, sonido.tramo) : undefined
    const desde = tramo?.desde ?? musica.recorrido.find((p) => p.compas === a?.compas)?.inicio ?? 0
    r.limitar(desde, tramo?.hasta ?? musica.duracion)
    r.contar('primera')
    r.cambiarVelocidad(velocidad)
    r.cambiarMetronomo(a ? sonido.metronomo ?? 0 : 0)
    for (const p of a?.partes ?? []) r.cambiarVolumen(p.id, sonido.volumen?.[p.id] ?? 1)
    this.grabacion = {
      id: crypto.randomUUID(), obraId: o.obraId, creada: Date.now(), duracion: 0, formato: 'aac', muestreo: r.audio.sampleRate, relleno: 0, pico: 0, antes: 0,
      atraso: leerAtraso(o.porDonde ?? 'parlante')?.segundos ?? 0, ajuste: leerAjuste(), porDonde: o.porDonde,
      musica: a && {
        semitonos: lectura.semitonos, partes: lectura.partes, ocultos: lectura.ocultos, volumen: sonido.volumen,
        desde, hasta: tramo?.hasta, velocidad, pulso: Math.round(musica.pulso * velocidad), compas: musica.recorrido.findLast((p) => p.inicio <= desde + 0.001)?.compas ?? 'c1',
      },
    }
    for (const t of o.microfono.getTracks()) t.addEventListener('ended', () => this.cortar('El micrófono se desconectó.'))
    r.audio.addEventListener('statechange', this.alCambiarEstado)
    document.addEventListener('visibilitychange', this.alSalir)
    this.empezar(desde).catch(() => this.cortar('No se pudo grabar.'))
  }

  private alCambiarEstado = () => { if (this.captando && this.reproductor.audio.state !== 'running') this.cortar('Otra app usó el sonido.') }
  private alSalir = () => { if (document.visibilityState !== 'visible') this.cortar('Saliste de la app.') }

  private async empezar(desde: number) {
    const { audio } = this.reproductor
    const g = this.grabacion
    await audio.resume()
    g.relleno = await medirRelleno(new OfflineAudioContext(1, 1, g.muestreo), g.muestreo)
    const llega = new Promise<void>((listo) => { this.seOye = listo })
    this.codificador = await crearCodificador(g.muestreo, (t) => this.guardar(t), () => this.cortar('No se pudo guardar el sonido.'))
    g.formato = this.codificador.formato
    if (!g.atraso) g.atraso = estimarAtraso(audio)
    this.dejar = await oir(audio, this.o.microfono, (m, hora) => this.alOir(m, hora))
    // El micrófono tarda en abrirse. En una sala muda puede no llegar nada: se empieza igual.
    await Promise.race([llega, new Promise((listo) => setTimeout(listo, 1500))])
    if (this.fin) return
    this.captando = true
    this.reproductor.tocar(desde, true)
    this.o.alEmpezar()
  }

  private alOir(muestras: Float32Array<ArrayBuffer>, hora: number) {
    let pico = 0
    for (const m of muestras) pico = Math.max(pico, Math.abs(m))
    if (pico) this.seOye?.()
    if (!this.captando) return
    const g = this.grabacion
    if (!g.duracion) g.antes = this.reproductor.comienzo! - hora
    g.pico = Math.max(g.pico, pico)
    g.duracion += muestras.length / g.muestreo
    this.nivel = Math.max(pico, this.nivel * 0.8)
    this.segundos = Math.max(0, g.duracion - g.antes)
    this.codificador!.sumar(muestras)
  }

  private guardar(trozo: Uint8Array<ArrayBuffer>) {
    if (this.lleno) return
    const n = this.trozos++
    const como = { ...this.grabacion }
    this.guardando = this.guardando.then(() => datos.guardarTrozo(como, n, trozo)).catch(() => {
      this.lleno = true
      this.trozos = Math.min(this.trozos, n)
      this.cortar('No queda espacio en la tablet.')
    })
  }

  private cortar(motivo: string) {
    this.motivo ??= motivo
    void this.terminar(0)
  }

  /** Lo último que se cantó todavía está llegando: espera antes de cerrar. */
  terminar(cola = 0.1): Promise<void> {
    return (this.fin ??= this.cerrar(this.motivo ? 0 : cola + this.grabacion.atraso))
  }

  private async cerrar(espera: number) {
    const g = this.grabacion
    this.reproductor.pausar()
    if (espera && this.captando) await new Promise((listo) => setTimeout(listo, espera * 1000))
    this.captando = false
    document.removeEventListener('visibilitychange', this.alSalir)
    this.dejar?.()
    soltarMicrofono(this.o.microfono)
    await this.codificador?.terminar()
    await this.guardando
    this.reproductor.cerrar()
    const sirve = this.trozos > 0 && g.duracion - g.antes - g.atraso >= MINIMO
    // Si se llenó la tablet, solo vale lo que se llegó a guardar.
    g.duracion = Math.min(g.duracion, (this.trozos * MUESTRAS_POR_TROZO) / g.muestreo)
    await (sirve ? datos.guardarGrabacion(g) : datos.borrarGrabacion(g.id)).catch(() => undefined)
    this.o.alTerminar(sirve ? g : undefined, this.motivo)
  }
}

/** La voz sola, desde que empezó la música, como un archivo que abre cualquier app. */
export async function exportarVoz(g: Grabacion, escribir: (trozo: Uint8Array) => Promise<void>): Promise<void> {
  const primera = Math.max(0, Math.floor((segundoDe(g, g.musica?.desde ?? 0) - 0.3) * g.muestreo))
  let salta = g.formato === 'aac' ? Math.floor(primera / 1024) : primera * 2
  if (g.formato === 'pcm') await escribir(cabeceraWav(Math.max(0, Math.round(g.duracion * g.muestreo) * 2 - salta), g.muestreo))
  for (let n = 0; ; n++) {
    const trozo = await datos.leerTrozo(g.id, n)
    if (!trozo) break
    const partes = g.formato === 'aac' ? cortarCuadros(trozo) : [trozo.subarray(salta)]
    await escribir(g.formato === 'aac' ? pegar(partes.slice(salta)) : partes[0]!)
    salta = Math.max(0, salta - (g.formato === 'aac' ? partes.length : trozo.length))
  }
}
