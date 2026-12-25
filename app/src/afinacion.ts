/** Reconoce qué altura tiene una voz. Todo pasa en el dispositivo: el sonido no se guarda ni se manda. */

export interface Reconocida {
  /** Como en MIDI, con decimales: 60,5 está justo entre Do y Do♯. */
  altura: number
  /** El medio de lo que se escuchó para reconocerla, en segundos. */
  hora: number
}

/** Para reconocer la altura alcanza con poca definición, y cuesta la novena parte. */
const RITMO = 16_000
/** Cuánto se compara, y cada cuánto. Con más, el vibrato cambia la nota antes de terminar de compararla. */
const VENTANA = 400
const PASO = 160
/** Cuántas veces por segundo se mira la altura. */
export const POR_SEGUNDO = RITMO / PASO
/** Los límites de la voz: un poco más grave que un bajo y más aguda que una soprano. */
const MIN_FRECUENCIA = 62
const MAX_FRECUENCIA = 1900
/** Más bajo que esto es ruido de sala. */
const MIN_NIVEL = 0.003
/** De 0 a 1, cuánto se repite el sonido. La voz pasa de 0,85 aun con mucho vibrato; el ruido no llega a 0,35. */
const MIN_CLARIDAD = 0.8
/** Suaviza los armónicos más agudos, que se corren primero con el vibrato. */
const SUAVE = 0.45
/** El primer parecido que llega a esta parte del mejor. Si se tomara el mejor, saldría una octava más grave. */
const CASI_EL_MEJOR = 0.93

export const alturaDe = (frecuencia: number) => 69 + 12 * Math.log2(frecuencia / 440)
export const frecuenciaDe = (altura: number) => 440 * 2 ** ((altura - 69) / 12)

/** Dónde está exactamente la cima entre tres puntos, y cuánto mide. */
function cima(a: number, b: number, c: number): [corrido: number, alto: number] {
  const curva = a - 2 * b + c
  if (curva >= 0) return [0, b]
  const corrido = (a - c) / (2 * curva)
  return [corrido, b - ((a - c) * corrido) / 4]
}

/** La frecuencia de un trozo, según cuánto hay que correrlo para que se parezca a sí mismo. `x` mide VENTANA más el mayor corrimiento. */
export function reconocer(x: Float32Array, ritmo: number): number | undefined {
  const mayor = x.length - VENTANA
  let energia = 0
  for (let i = 0; i < VENTANA; i++) energia += x[i]! ** 2
  if (Math.sqrt(energia / VENTANA) < MIN_NIVEL) return undefined
  const parecido = new Float32Array(mayor)
  let corrida = energia
  for (let k = 0; k < mayor; k++) {
    let suma = 0
    for (let i = 0; i < VENTANA; i++) suma += x[i]! * x[i + k]!
    parecido[k] = (2 * suma) / (energia + corrida + 1e-9)
    corrida += x[k + VENTANA]! ** 2 - x[k]! ** 2
  }
  // Cerca de cero todo se parece a sí mismo: se empieza después de que deja de parecerse.
  let k = 1
  while (k < mayor && parecido[k]! > 0) k++
  const cimas: { en: number; alto: number }[] = []
  for (; k < mayor - 1; k++) {
    if (parecido[k]! < 0.5 || parecido[k]! < parecido[k - 1]! || parecido[k]! <= parecido[k + 1]!) continue
    const [corrido, alto] = cima(parecido[k - 1]!, parecido[k]!, parecido[k + 1]!)
    cimas.push({ en: k + corrido, alto })
  }
  const mejor = Math.max(0, ...cimas.map((c) => c.alto))
  if (mejor < MIN_CLARIDAD) return undefined
  const primera = cimas.find((c) => c.alto >= mejor * CASI_EL_MEJOR)!
  // Varias vueltas después, el mismo error de medida pesa menos.
  let periodo = primera.en
  for (let vueltas = 2; ; vueltas++) {
    const otra = cimas.find((c) => Math.abs(c.en - periodo * vueltas) < Math.max(1.5, periodo * 0.08))
    if (!otra || otra.alto < primera.alto * 0.9) break
    periodo = otra.en / vueltas
  }
  const frecuencia = ritmo / periodo
  return frecuencia >= MIN_FRECUENCIA && frecuencia <= MAX_FRECUENCIA ? frecuencia : undefined
}

/** Va recibiendo el sonido y avisa qué altura tiene, unas cien veces por segundo. Sin altura: silencio, ruido o una consonante. */
export class Oido {
  private readonly junta: number
  private readonly ritmo: number
  private readonly trozo: Float32Array<ArrayBuffer>
  private hay = 0
  private suma = 0
  private van = 0
  private previa = 0
  private limpia = 0
  private suave = 0

  constructor(muestreo: number, private readonly alReconocer: (hora: number, altura: number | undefined) => void) {
    this.junta = Math.max(1, Math.round(muestreo / RITMO))
    this.ritmo = muestreo / this.junta
    this.trozo = new Float32Array(VENTANA + Math.ceil(this.ritmo / MIN_FRECUENCIA) + 2)
  }

  /** `hora` es la de la primera muestra. */
  sumar(muestras: Float32Array, hora: number) {
    const { trozo, junta } = this
    for (let i = 0; i < muestras.length; i++) {
      this.suma += muestras[i]!
      if (++this.van < junta) continue
      const nueva = this.suma / junta
      this.suma = this.van = 0
      // Saca los golpes y el zumbido grave de la sala.
      this.limpia = 0.98 * (this.limpia + nueva - this.previa)
      this.previa = nueva
      this.suave += SUAVE * (this.limpia - this.suave)
      trozo[this.hay++] = this.suave
      if (this.hay < trozo.length) continue
      const f = reconocer(trozo, this.ritmo)
      this.alReconocer(hora + (i / junta - trozo.length / 2) / this.ritmo, f && alturaDe(f))
      trozo.copyWithin(0, PASO)
      this.hay -= PASO
    }
  }
}

const promedio = (ns: number[]) => ns.reduce((a, b) => a + b, 0) / ns.length
export function mediana(ns: number[]): number {
  const orden = ns.toSorted((a, b) => a - b)
  const medio = orden.length >> 1
  return orden.length % 2 ? orden[medio]! : (orden[medio - 1]! + orden[medio]!) / 2
}

/** Cuánto hay que correr las alturas si el La de referencia no es 440. */
export const correrPorLa = (la: number) => 12 * Math.log2(la / 440)

export interface Medida { nota: number; desvio: number }

/** Una vuelta de vibrato: promediándola entera, se ve la nota y no el temblor. */
const VUELTA = 0.18
/** Cuánto se sigue mostrando la última nota después de callar. */
const QUEDA = 0.35

/** La nota que se muestra en el afinador, y cuánto se desvía en semitonos. */
export class Aguja {
  la = 440
  private oidas: Reconocida[] = []
  private medida?: Medida

  mover(hora: number, altura: number | undefined): Medida | undefined {
    if (altura !== undefined) this.oidas.push({ hora, altura })
    this.oidas = this.oidas.filter((o) => o.hora > hora - QUEDA)
    if (!this.oidas.length) return (this.medida = undefined)
    const recientes = this.oidas.filter((o) => o.hora > hora - VUELTA)
    // Con menos, puede ser una consonante o un golpe.
    if (recientes.length < 5) return this.medida
    const centro = mediana(recientes.slice(-8).map((o) => o.altura))
    const ahora = promedio(recientes.filter((o) => Math.abs(o.altura - centro) < 1.2).map((o) => o.altura)) - correrPorLa(this.la)
    // Entre dos notas, se queda en la que estaba: si no, salta de una a otra.
    const nota = this.medida && Math.abs(ahora - this.medida.nota) < 0.6 ? this.medida.nota : Math.round(ahora)
    return (this.medida = { nota, desvio: ahora - nota })
  }
}

/** Cuánto hay que sostener una nota para tomarla. */
const SOSTENER = 0.9

/** Avisa cuando una nota se sostuvo sin moverse. Sirve para cantar el registro en lugar de elegirlo. */
export class Sostenida {
  private oidas: { hora: number; altura?: number }[] = []

  mover(hora: number, altura: number | undefined): number | undefined {
    this.oidas.push({ hora, altura })
    const empezo = this.oidas[0]!.hora <= hora - SOSTENER
    this.oidas = this.oidas.filter((o) => o.hora > hora - SOSTENER)
    const alturas = this.oidas.flatMap((o) => o.altura ?? [])
    if (!empezo || alturas.length < this.oidas.length * 0.85) return undefined
    const centro = mediana(alturas)
    return alturas.filter((a) => Math.abs(a - centro) < 1).length > alturas.length * 0.95 ? Math.round(promedio(alturas)) : undefined
  }
}
