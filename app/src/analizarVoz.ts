import { Oido, type Reconocida } from './afinacion'
import { comparar, type Resumen } from './comparar'
import type { Grabacion, MiParte } from './datos'
import { decodificar, MUESTRAS_POR_TROZO } from './formatoDeVoz'
import { seguirVoz, type Musica, type SonidoPropio } from './musica'
import { alcance, lugarDe } from './voz'

type Leer = (n: number) => Promise<Uint8Array<ArrayBuffer> | undefined>

/** Lo que tenía que cantar mientras se grababa. Después del último compás del tramo ya no: puede estar hablando. */
export function esperadasEn(g: Grabacion, musica: Musica, miParte: MiParte): SonidoPropio[] {
  const { desde, hasta } = alcance(g)
  const fin = Math.min(hasta + 0.05, (g.musica?.hasta ?? Infinity) + 0.01)
  return seguirVoz(musica, miParte).filter((s) => s.inicio >= desde - 0.01 && s.inicio + s.duracion <= fin)
}

/** Compara una grabación con lo que tenía que cantar. Lee de a un trozo, para no llenar la memoria. */
export async function analizarVoz(g: Grabacion, musica: Musica, miParte: MiParte, leer: Leer, alAvanzar: (parte: number) => void, corte: AbortSignal): Promise<Resumen> {
  const audio = new OfflineAudioContext(1, 1, g.muestreo)
  const dura = MUESTRAS_POR_TROZO / g.muestreo
  const oidas: Reconocida[] = []
  const oido = new Oido(g.muestreo, (segundo, altura) => { if (altura !== undefined) oidas.push({ hora: lugarDe(g, segundo), altura }) })
  let anterior: Uint8Array<ArrayBuffer> | undefined
  for (let n = 0; ; n++) {
    const trozo = await leer(n)
    corte.throwIfAborted()
    if (!trozo) break
    const sonido = await decodificar(audio, g.formato, g.muestreo, trozo, anterior)
    anterior = trozo
    oido.sumar(sonido.getChannelData(0), n * dura - g.relleno / g.muestreo)
    alAvanzar(Math.min(1, ((n + 1) * dura) / g.duracion))
    await new Promise((listo) => setTimeout(listo))
  }
  return comparar(esperadasEn(g, musica, miParte), oidas, g.musica?.velocidad ?? 1)
}
