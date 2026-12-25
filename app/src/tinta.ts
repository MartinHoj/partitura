/** Encuentra la música dentro de una hoja dibujada en chico, sin las motas ni la sombra que deja el borde de un escaneo. */

/** Una parte de la hoja, en fracciones de su ancho y su alto. */
export interface Recorte { x0: number; y0: number; x1: number; y1: number }

export interface Tinta {
  /** Hasta dónde hay música. */
  recorte: Recorte
  /** Qué parte de cada fila tiene tinta, de arriba hacia abajo. */
  filas: Float32Array
}

export const ENTERA: Recorte = { x0: 0, y0: 0, x1: 1, y1: 1 }

/** Con este ancho se mide. Una cabeza de nota ocupa unos 4 píxeles; una línea del pentagrama, menos de uno. */
export const ANCHO_DE_MEDIDA = 480
/** Cuánto más oscura que el papel tiene que ser la tinta, de 0 a 255. Las líneas finas llegan grises. */
const CONTRASTE = 40
/** Una mancha de más de 5 × 5 toda negra que toca el borde es sombra: nada de la música es tan macizo. */
const MACIZO = 2
/** Una mancha de hasta este lado es polvo. */
const MOTA = 3
/** Hasta este lado puede ser polvo o una digitación: cuenta si está cerca de la música. */
const CHICA = 5
const CERCA = 14
/** El papel que se deja alrededor. */
const AIRE = 0.015

/** `alfa` dice cuánta tinta hay en cada píxel, de 0 a 255. */
export function medirTinta(alfa: Uint8Array, ancho: number, alto: number): Tinta {
  const papel = mediana(alfa)
  const tinta = Uint8Array.from(alfa, (a) => (a > papel + CONTRASTE ? 1 : 0))
  sacarSombra(tinta, ancho, alto)
  const chicas = sacarMotas(tinta, ancho, alto)

  const filas = new Float32Array(alto)
  let [x0, y0, x1, y1] = [ancho, alto, -1, -1]
  for (let y = 0, i = 0; y < alto; y++) {
    for (let x = 0; x < ancho; x++, i++) {
      if (!tinta[i]) continue
      filas[y]! += 1 / ancho
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      y1 = y
    }
  }
  if (x1 < 0) return { recorte: ENTERA, filas }
  const cerca = chicas.filter(([a, b, c, d]) => b >= x0 - CERCA && a <= x1 + CERCA && d >= y0 - CERCA && c <= y1 + CERCA)
  for (const [a, b, c, d] of cerca) [x0, x1, y0, y1] = [Math.min(x0, a), Math.max(x1, b), Math.min(y0, c), Math.max(y1, d)]
  const aire = AIRE * ancho
  return {
    recorte: {
      x0: Math.max(0, (x0 - aire) / ancho),
      y0: Math.max(0, (y0 - aire) / alto),
      x1: Math.min(1, (x1 + 1 + aire) / ancho),
      y1: Math.min(1, (y1 + 1 + aire) / alto),
    },
    filas,
  }
}

function mediana(alfa: Uint8Array): number {
  const cuantos = new Uint32Array(256)
  for (const a of alfa) cuantos[a]!++
  let van = 0
  for (let a = 0; a < 256; a++) if ((van += cuantos[a]!) * 2 >= alfa.length) return a
  return 255
}

/** Borra las manchas macizas que tocan el borde. Una línea del pentagrama que llega hasta el borde queda. */
function sacarSombra(tinta: Uint8Array, ancho: number, alto: number) {
  // Suma acumulada: cuánta tinta hay en cualquier rectángulo, en cuatro lecturas.
  const suma = new Uint32Array((ancho + 1) * (alto + 1))
  for (let y = 0; y < alto; y++) {
    let fila = 0
    for (let x = 0; x < ancho; x++) {
      fila += tinta[y * ancho + x]!
      suma[(y + 1) * (ancho + 1) + x + 1] = suma[y * (ancho + 1) + x + 1]! + fila
    }
  }
  const macizo = (i: number) => {
    const [x, y] = [i % ancho, Math.floor(i / ancho)]
    const [a, b] = [Math.max(0, x - MACIZO), Math.min(ancho, x + MACIZO + 1)]
    const [c, d] = [Math.max(0, y - MACIZO), Math.min(alto, y + MACIZO + 1)]
    const hay = suma[d * (ancho + 1) + b]! - suma[c * (ancho + 1) + b]! - suma[d * (ancho + 1) + a]! + suma[c * (ancho + 1) + a]!
    return hay === (b - a) * (d - c)
  }
  const vistos = new Uint8Array(tinta.length)
  const cola: number[] = []
  const probar = (i: number) => {
    if (vistos[i] || !tinta[i] || !macizo(i)) return
    vistos[i] = 1
    cola.push(i)
  }
  for (let x = 0; x < ancho; x++) { probar(x); probar((alto - 1) * ancho + x) }
  for (let y = 0; y < alto; y++) { probar(y * ancho); probar(y * ancho + ancho - 1) }
  for (let k = 0; k < cola.length; k++) {
    const i = cola[k]!
    const x = i % ancho
    if (x > 0) probar(i - 1)
    if (x < ancho - 1) probar(i + 1)
    if (i >= ancho) probar(i - ancho)
    if (i + ancho < tinta.length) probar(i + ancho)
  }
  // Con su borde, que no llega a ser macizo.
  const borde = MACIZO + 1
  for (const i of cola) {
    const [x, y] = [i % ancho, Math.floor(i / ancho)]
    for (let b = Math.max(0, y - borde); b <= Math.min(alto - 1, y + borde); b++) tinta.fill(0, b * ancho + Math.max(0, x - borde), b * ancho + Math.min(ancho, x + borde + 1))
  }
}

/** Borra lo suelto y diminuto: polvo y ruido de un escaneo. Devuelve lo que podría ser música, como [izquierda, derecha, arriba, abajo]. */
function sacarMotas(tinta: Uint8Array, ancho: number, alto: number) {
  const chicas: [number, number, number, number][] = []
  const vistos = new Uint8Array(tinta.length)
  for (let i = 0; i < tinta.length; i++) {
    if (!tinta[i] || vistos[i]) continue
    vistos[i] = 1
    const mancha = [i]
    let [a, b, c, d] = [ancho, -1, alto, -1]
    for (let k = 0; k < mancha.length; k++) {
      const j = mancha[k]!
      const [x, y] = [j % ancho, Math.floor(j / ancho)]
      if (x < a) a = x
      if (x > b) b = x
      if (y < c) c = y
      if (y > d) d = y
      for (let v = Math.max(0, y - 1); v <= Math.min(alto - 1, y + 1); v++) {
        for (let u = Math.max(0, x - 1); u <= Math.min(ancho - 1, x + 1); u++) {
          const n = v * ancho + u
          if (!tinta[n] || vistos[n]) continue
          vistos[n] = 1
          mancha.push(n)
        }
      }
    }
    const lado = Math.max(b - a, d - c) + 1
    if (lado > CHICA) continue
    for (const j of mancha) tinta[j] = 0
    if (lado > MOTA) chicas.push([a, b, c, d])
  }
  return chicas
}
