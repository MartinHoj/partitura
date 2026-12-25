/** Escribe un PDF de imágenes, una por página, a medida que llegan: así una obra larga no llena la memoria. */

export interface PaginaDePdf {
  jpeg: Uint8Array
  /** En píxeles. */
  ancho: number
  alto: number
  /** Cuánto mide la hoja de ancho, en puntos: 72 por pulgada. */
  puntos: number
}

const CATALOGO = 1
const PAGINAS = 2

export function escribirPdf(escribir: (trozo: Uint8Array) => Promise<void> | void) {
  const lugares: number[] = []
  const hojas: number[] = []
  let largo = 0
  let ultimo = PAGINAS

  async function sumar(...trozos: (string | Uint8Array)[]) {
    for (const t of trozos) {
      const b = typeof t === 'string' ? new TextEncoder().encode(t) : t
      largo += b.length
      await escribir(b)
    }
  }
  async function objeto(n: number, ...contenido: (string | Uint8Array)[]) {
    lugares[n] = largo
    await sumar(`${n} 0 obj\n`, ...contenido, '\nendobj\n')
  }

  return {
    async pagina({ jpeg, ancho, alto, puntos }: PaginaDePdf) {
      if (!largo) await sumar('%PDF-1.4\n')
      const [hoja, imagen, contenido] = [++ultimo, ++ultimo, ++ultimo]
      hojas.push(hoja)
      const medidas = `${puntos} ${((puntos * alto) / ancho).toFixed(2)}`
      const dibujo = `q ${medidas.replace(' ', ' 0 0 ')} 0 0 cm /F Do Q`
      await objeto(hoja, `<< /Type /Page /Parent ${PAGINAS} 0 R /MediaBox [0 0 ${medidas}] /Resources << /XObject << /F ${imagen} 0 R >> >> /Contents ${contenido} 0 R >>`)
      await objeto(imagen, `<< /Type /XObject /Subtype /Image /Width ${ancho} /Height ${alto} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, '\nendstream')
      await objeto(contenido, `<< /Length ${dibujo.length} >>\nstream\n${dibujo}\nendstream`)
    },
    async terminar() {
      await objeto(PAGINAS, `<< /Type /Pages /Count ${hojas.length} /Kids [${hojas.map((h) => `${h} 0 R`).join(' ')}] >>`)
      await objeto(CATALOGO, `<< /Type /Catalog /Pages ${PAGINAS} 0 R >>`)
      const indice = largo
      const total = ultimo + 1
      await sumar(`xref\n0 ${total}\n0000000000 65535 f \n${lugares.slice(1).map((l) => `${String(l).padStart(10, '0')} 00000 n \n`).join('')}`)
      await sumar(`trailer\n<< /Size ${total} /Root ${CATALOGO} 0 R >>\nstartxref\n${indice}\n%%EOF\n`)
    },
  }
}
