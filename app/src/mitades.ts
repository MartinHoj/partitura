/** Pasar de a media página: arriba ya se ve la que sigue, y abajo queda el final de la actual. */

/** Un renglón de música, o varios que no se pueden separar: dónde empieza y dónde termina en la pantalla. */
export interface Renglon { arriba: number; abajo: number }

export interface Corte {
  /** Desde acá hacia abajo sigue la página actual. */
  corte: number
  /** Hasta acá se ve la que sigue. Lo que queda en el medio es papel. */
  hasta: number
}

/** El corte se busca lejos de los bordes: con casi nada arriba o abajo, no sirve. */
const BORDE = 0.2
/** Lo que se le deja de aire al renglón de abajo. */
const AIRE = 6

/** Corta entre dos renglones, lo más cerca posible del medio. Si no hay dónde, la página se pasa entera. */
export function elegirCorte(actual: Renglon[], siguiente: Renglon[], alto: number): Corte | undefined {
  const cortes = actual.slice(1).flatMap((r, i) => {
    const antes = actual[i]!.abajo
    const corte = r.arriba - Math.min(AIRE, Math.max(0, r.arriba - antes) / 2)
    return corte > alto * BORDE && corte < alto * (1 - BORDE) ? [corte] : []
  })
  const corte = cortes.sort((a, b) => Math.abs(a - alto / 2) - Math.abs(b - alto / 2))[0]
  if (corte === undefined) return undefined
  const entran = siguiente.filter((r) => r.abajo <= corte).length
  // Sin un renglón entero de la que sigue, no se adelanta nada.
  if (!entran) return undefined
  const resto = siguiente[entran]
  return { corte, hasta: resto ? Math.min(corte, (siguiente[entran - 1]!.abajo + Math.max(siguiente[entran - 1]!.abajo, resto.arriba)) / 2) : corte }
}

/** Separa los renglones de una página según cuánta tinta hay en cada fila. Devuelve dónde empieza y termina cada uno, de 0 a 1. */
export function separarRenglones(filas: Float32Array): Renglon[] {
  const bloques: Renglon[] = []
  filas.forEach((tinta, y) => {
    if (!tinta) return
    const ultimo = bloques.at(-1)
    if (ultimo && ultimo.abajo === y) ultimo.abajo = y + 1
    else bloques.push({ arriba: y, abajo: y + 1 })
  })
  // Entre un pentagrama y su letra también hay blanco, pero mucho menos que entre dos renglones.
  const n = filas.length
  const blancos = bloques.slice(1).map((b, i) => ({ alto: b.arriba - bloques[i]!.abajo, medio: (b.arriba + bloques[i]!.abajo) / 2 / n }))
  const mayor = Math.max(0, ...blancos.filter((b) => b.medio > BORDE && b.medio < 1 - BORDE).map((b) => b.alto))
  const renglones: Renglon[] = []
  bloques.forEach((b, i) => {
    if (i && blancos[i - 1]!.alto * 3 < mayor) renglones.at(-1)!.abajo = b.abajo
    else renglones.push({ ...b })
  })
  return renglones.map((r) => ({ arriba: r.arriba / n, abajo: r.abajo / n }))
}
