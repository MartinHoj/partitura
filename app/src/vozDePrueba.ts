import { frecuenciaDe } from './afinacion'

/** Una voz inventada para las pruebas: muchos armónicos, con más fuerza cerca de los formantes de una vocal. */
export function cantar(altura: number, segundos: number, { muestreo = 48_000, volumen = 0.1, vibrato = 0, vocal = [700, 1200, 2600], ruido = 0.001 } = {}): Float32Array<ArrayBuffer> {
  const base = frecuenciaDe(altura)
  const armonicos = Array.from({ length: Math.min(40, Math.floor(7000 / base)) }, (_, i) => {
    const f = base * (i + 1)
    return (0.15 + vocal.reduce((t, v) => t + Math.exp(-(((f - v) / 180) ** 2)), 0)) / (i + 1)
  })
  const total = Math.hypot(...armonicos)
  let fase = 0
  return Float32Array.from({ length: Math.round(segundos * muestreo) }, (_, i) => {
    // El vibrato va y viene unas seis veces por segundo.
    fase += (2 * Math.PI * base * 2 ** ((vibrato * Math.sin((2 * Math.PI * 5.8 * i) / muestreo)) / 12)) / muestreo
    let x = 0
    for (const [k, a] of armonicos.entries()) x += a * Math.sin((k + 1) * fase + k * k)
    return (x / total) * volumen + (Math.random() * 2 - 1) * ruido
  })
}
