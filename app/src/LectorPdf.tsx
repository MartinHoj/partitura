import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Caja } from './anclas'
import { Hoja } from './Hoja'
import { abrirPdf, type Pdf } from './pdf'
import { useMedidas } from './useMedidas'
import { usePedal } from './usePedal'
import { ladoTocado, type PropsVista } from './vista'

interface Props extends PropsVista {
  contenido: ArrayBuffer
}

interface Lamina {
  pagina: number
  ancho: number
  alto: number
  canvas: HTMLCanvasElement
}

export function LectorPdf({ contenido, lectura, alLeer, alFallar, alCronometrar, ...anotar }: Props) {
  const [zona, medidas] = useMedidas<HTMLElement>()
  const papel = useRef<HTMLDivElement>(null)
  const listas = useRef(new Map<string, Promise<Lamina>>())
  const anterior = useRef<Lamina>(undefined)
  const [pdf, setPdf] = useState<Pdf>()
  const [lamina, setLamina] = useState<Lamina>()
  const { paginaPdf: pagina, zoomPdf: zoom } = lectura

  useEffect(() => {
    let abierto: Pdf | undefined
    let vigente = true
    abrirPdf(contenido).then(
      (p) => {
        abierto = p
        if (vigente) setPdf(p)
        else p.cerrar()
      },
      (e: Error) => vigente && alFallar(e.message),
    )
    return () => {
      vigente = false
      abierto?.cerrar()
      listas.current.clear()
    }
  }, [contenido])

  useEffect(() => {
    if (!pdf || !medidas) return
    let vigente = true
    const inicio = performance.now()

    function preparar(n: number): Promise<Lamina> {
      const clave = `${n} ${medidas!.ancho} ${medidas!.alto} ${zoom}`
      const guardada = listas.current.get(clave)
      if (guardada) return guardada
      const nueva = (async () => {
        const hoja = await pdf!.medidas(n)
        const proporcion = hoja.alto / hoja.ancho
        // Acostada, la hoja entera no se leería: ocupa todo el ancho y se avanza de a tramos.
        const base = medidas!.ancho > medidas!.alto ? medidas!.ancho : Math.min(medidas!.ancho, medidas!.alto / proporcion)
        const ancho = Math.floor(base * zoom)
        const canvas = await pdf!.dibujar(n, ancho, window.devicePixelRatio || 1)
        return { pagina: n, ancho, alto: Math.floor(ancho * proporcion), canvas }
      })()
      listas.current.set(clave, nueva)
      nueva.catch(() => listas.current.delete(clave))
      // Alcanza con la hoja actual, la anterior y la siguiente.
      for (const vieja of listas.current.keys()) if (listas.current.size > 3) listas.current.delete(vieja)
      return nueva
    }

    preparar(Math.min(pagina, pdf.paginas)).then(
      (l) => {
        if (!vigente) return
        setLamina(l)
        requestAnimationFrame(() => alCronometrar({ pagina: performance.now() - inicio }))
        if (l.pagina < pdf.paginas) preparar(l.pagina + 1).catch(() => {})
      },
      () => vigente && alFallar(`No se pudo mostrar la página ${pagina}.`),
    )
    return () => { vigente = false }
  }, [pdf, medidas, pagina, zoom])

  useLayoutEffect(() => {
    if (!lamina) return
    papel.current!.replaceChildren(lamina.canvas)
    const z = zona.current!
    const antes = anterior.current
    anterior.current = lamina
    if (!antes) return
    if (antes.pagina !== lamina.pagina) z.scrollTop = antes.pagina < lamina.pagina ? 0 : z.scrollHeight
    else if (antes.ancho !== lamina.ancho) {
      // Agrandar mantiene en el centro lo que se estaba mirando.
      const r = lamina.ancho / antes.ancho
      z.scrollTop = (z.scrollTop + z.clientHeight / 2) * r - z.clientHeight / 2
      z.scrollLeft = (z.scrollLeft + z.clientWidth / 2) * r - z.clientWidth / 2
    }
  }, [lamina])

  const cajas = useMemo<Caja[]>(
    () => (lamina ? [{ compas: `p${lamina.pagina}`, pentagrama: 0, x: 0, y: 0, ancho: lamina.ancho, alto: lamina.alto }] : []),
    [lamina],
  )

  /** Avanza lo que falta ver de la hoja y recién después cambia de página. */
  function pasar(paso: number) {
    const z = zona.current!
    if (!pdf || !lamina || !paso) return
    const falta = paso > 0 ? z.scrollHeight - z.clientHeight - z.scrollTop : z.scrollTop
    if (falta > 8) return z.scrollBy({ top: paso * Math.min(falta, z.clientHeight * 0.85) })
    const siguiente = Math.min(pdf.paginas, Math.max(1, lamina.pagina + paso))
    if (siguiente !== pagina) alLeer({ paginaPdf: siguiente })
  }

  usePedal(pasar)

  return (
    <div className="marco">
      <main ref={zona} className="rollo" onClick={(e) => anotar.herramienta === 'leer' && pasar(ladoTocado(e))}>
        {!lamina && <p>Abriendo…</p>}
        <Hoja {...anotar} cajas={cajas} style={{ width: lamina?.ancho ?? 0, height: lamina?.alto ?? 0 }}>
          <div ref={papel} className="papel" />
        </Hoja>
      </main>
      {pdf && lamina && <span className="numero">{lamina.pagina} / {pdf.paginas}</span>}
    </div>
  )
}
