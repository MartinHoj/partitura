/** Un pentagrama dentro de un compás, en píxeles de la hoja. */
export interface Caja {
  compas: string
  pentagrama: number
  x: number
  y: number
  ancho: number
  alto: number
}

export interface Punto {
  x: number
  y: number
}

/** Tramo de un trazo dentro de un compás. Los puntos son relativos a su caja. */
export interface Tramo {
  compas: string
  pentagrama: number
  puntos: Punto[]
}

function distancia(p: Punto, c: Caja): number {
  const dx = Math.max(c.x - p.x, 0, p.x - (c.x + c.ancho))
  const dy = Math.max(c.y - p.y, 0, p.y - (c.y + c.alto))
  return Math.hypot(dx, dy)
}

export function masCercana(p: Punto, cajas: Caja[]): Caja | undefined {
  let mejor: Caja | undefined
  let menor = Infinity
  for (const c of cajas) {
    const d = distancia(p, c)
    if (d < menor) [mejor, menor] = [c, d]
  }
  return mejor
}

const relativo = (p: Punto, c: Caja): Punto => ({ x: (p.x - c.x) / c.ancho, y: (p.y - c.y) / c.alto })

const PASO = 6

/** Agrega puntos intermedios: un dedo rápido puede saltear un compás entero entre dos muestras. */
function densificar(trazo: Punto[]): Punto[] {
  return trazo.flatMap((p, i) => {
    const a = trazo[i - 1]
    if (!a) return [p]
    const n = Math.max(1, Math.ceil(Math.hypot(p.x - a.x, p.y - a.y) / PASO))
    return Array.from({ length: n }, (_, k) => ({
      x: a.x + ((p.x - a.x) * (k + 1)) / n,
      y: a.y + ((p.y - a.y) * (k + 1)) / n,
    }))
  })
}

/** Lleva un punto al borde del compás, para que el trazo no lo desborde al cambiar de renglón. */
const alBorde = (p: Punto, c: Caja): Punto => ({ x: Math.min(c.x + c.ancho, Math.max(c.x, p.x)), y: p.y })

/** Ata un trazo a los compases que recorre, para que siga a la música. */
export function anclar(trazo: Punto[], cajas: Caja[]): Tramo[] {
  const primera = trazo[0] && masCercana(trazo[0], cajas)
  if (!primera) return []
  // El trazo entero queda en el pentagrama donde empezó.
  const candidatas = cajas.filter((c) => c.pentagrama === primera.pentagrama)
  const tramos: Tramo[] = []
  let caja: Caja | undefined
  let anterior: Punto | undefined
  for (const p of densificar(trazo)) {
    const siguiente = masCercana(p, candidatas)!
    if (siguiente !== caja) {
      if (caja) tramos.at(-1)!.puntos.push(relativo(alBorde(p, caja), caja))
      tramos.push({ compas: siguiente.compas, pentagrama: siguiente.pentagrama, puntos: [] })
      if (anterior) tramos.at(-1)!.puntos.push(relativo(alBorde(anterior, siguiente), siguiente))
      caja = siguiente
    }
    tramos.at(-1)!.puntos.push(relativo(p, siguiente))
    anterior = p
  }
  return tramos
}

/** Ata un texto o un símbolo al pentagrama más cercano, sin repartirlo entre compases. */
export function fijar(puntos: Punto[], cajas: Caja[]): Tramo[] {
  const caja = puntos[0] && masCercana(puntos[0], cajas)
  return caja ? [{ compas: caja.compas, pentagrama: caja.pentagrama, puntos: puntos.map((p) => relativo(p, caja)) }] : []
}

/** Vuelve a ubicar un tramo. Devuelve nada si su compás no está en esta hoja. */
export function ubicar(tramo: Tramo, cajas: Caja[]): { caja: Caja; puntos: Punto[] } | undefined {
  const caja = cajas.find((c) => c.compas === tramo.compas && c.pentagrama === tramo.pentagrama)
  return caja && { caja, puntos: tramo.puntos.map((p) => ({ x: caja.x + p.x * caja.ancho, y: caja.y + p.y * caja.alto })) }
}

/** Distancia de un punto a un trazo ya ubicado, para borrar tocándolo. */
export function distanciaATrazo(p: Punto, trazo: Punto[]): number {
  let menor = Infinity
  trazo.forEach((b, i) => {
    const a = trazo[i - 1] ?? b
    const [dx, dy] = [b.x - a.x, b.y - a.y]
    const largo = dx * dx + dy * dy
    const t = largo ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / largo)) : 0
    menor = Math.min(menor, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy))
  })
  return menor
}

/**
 * Lee las cajas de los pentagramas de una hoja dibujada por Verovio.
 * `numeros` dice cuál es cada uno en la partitura completa: con partes ocultas, las marcas no cambian de lugar.
 */
export function leerCajas(hoja: Element, numeros?: number[]): Caja[] {
  const origen = hoja.getBoundingClientRect()
  return [...hoja.querySelectorAll('g.measure')].flatMap((compas) =>
    [...compas.querySelectorAll('g.staff')].flatMap((pentagrama, i) => {
      // Los primeros cinco trazos de un pentagrama son sus líneas.
      const lineas = [...pentagrama.querySelectorAll(':scope > path')].slice(0, 5).map((l) => l.getBoundingClientRect())
      const [primera, ultima] = [lineas[0], lineas.at(-1)]
      if (!primera || !ultima || !primera.width) return []
      return [{
        compas: compas.id,
        pentagrama: numeros?.[i] ?? i,
        x: primera.left - origen.left,
        y: primera.top - origen.top,
        ancho: primera.width,
        alto: Math.max(1, ultima.bottom - primera.top),
      }]
    }),
  )
}
