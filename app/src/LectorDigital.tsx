import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { leerCajas, masCercana, type Caja } from './anclas'
import { Hoja } from './Hoja'
import { abrir, buscarPagina, dibujar } from './motor'
import { leerPartes, pentagramasVisibles } from './partes'
import { ladoTocado, type PropsVista } from './vista'
import { useMedidas } from './useMedidas'
import { usePedal } from './usePedal'

interface Props extends PropsVista {
  musicxml: string
  dudosos: string[]
  /** El compás que se escucha o que se está eligiendo. La página lo sigue. */
  senalado?: string
  /** Tocar la música elige un compás. Los costados siguen pasando de página, salvo que se esté eligiendo. */
  alTocarCompas?: (compas: string) => void
  eligiendo?: boolean
}

export function LectorDigital({ musicxml, dudosos, senalado, alTocarCompas, eligiendo, lectura, alLeer, alFallar, alCronometrar, ...anotar }: Props) {
  const [zona, medidas] = useMedidas<HTMLElement>()
  const musica = useRef<HTMLDivElement>(null)
  const [posicion, setPosicion] = useState<{ pagina: number; paginas: number; carga: number }>()
  const [svg, setSvg] = useState('')
  const [cajas, setCajas] = useState<Caja[]>([])
  const { tamano, semitonos, partes, ocultos } = lectura
  const todas = useMemo(() => leerPartes(musicxml), [musicxml])
  const compas = useRef(lectura.compas)

  useEffect(() => {
    if (!medidas) return
    let vigente = true
    abrir(musicxml, { ...medidas, tamano, semitonos, partes, ocultos }, compas.current).then(
      ({ pagina, paginas, ms }) => {
        if (!vigente) return
        setPosicion((p) => ({ pagina, paginas, carga: (p?.carga ?? 0) + 1 }))
        alCronometrar({ preparar: ms })
      },
      (e: Error) => vigente && alFallar(e.message),
    )
    return () => { vigente = false }
    // alFallar y alCronometrar no cambian lo que se dibuja.
  }, [musicxml, medidas, tamano, semitonos, partes, ocultos])

  useEffect(() => {
    if (!posicion) return
    let vigente = true
    const inicio = performance.now()
    dibujar(posicion.pagina).then(
      (r) => {
        if (!vigente) return
        setSvg(r.svg)
        requestAnimationFrame(() => alCronometrar({ pagina: performance.now() - inicio }))
      },
      (e: Error) => vigente && alFallar(e.message),
    )
    return () => { vigente = false }
  }, [posicion])

  useLayoutEffect(() => {
    if (!svg) return
    musica.current!.innerHTML = svg
    const nuevas = leerCajas(musica.current!, pentagramasVisibles(todas, partes))
    setCajas(nuevas)
    // El compás recordado cambia solo al salir de su página: así, agrandar y achicar vuelve al mismo lugar.
    const primero = nuevas[0]?.compas
    if (primero && !nuevas.some((c) => c.compas === compas.current)) {
      compas.current = primero
      alLeer({ compas: primero })
    }
  }, [svg])

  useEffect(() => {
    if (!senalado || eligiendo || cajas.some((c) => c.compas === senalado)) return
    let vigente = true
    buscarPagina(senalado).then((pagina) => vigente && pagina && setPosicion((p) => p && { ...p, pagina }), () => undefined)
    return () => { vigente = false }
    // Dar vuelta la página a mano no la trae de vuelta: recién la mueve el compás siguiente.
  }, [senalado])

  function pasar(paso: number) {
    setPosicion((p) => {
      const pagina = p && Math.min(p.paginas, Math.max(1, p.pagina + paso))
      return p && pagina !== p.pagina ? { ...p, pagina: pagina! } : p
    })
  }

  usePedal(pasar)

  function tocar(e: MouseEvent<HTMLElement>) {
    if (anotar.herramienta !== 'leer' || (e.target as Element).closest('button')) return
    const lado = eligiendo ? 0 : ladoTocado(e)
    if (lado || !alTocarCompas) return pasar(lado)
    const r = musica.current!.getBoundingClientRect()
    const caja = masCercana({ x: e.clientX - r.left, y: e.clientY - r.top }, cajas)
    if (caja) alTocarCompas(caja.compas)
  }

  return (
    <main ref={zona} onClick={tocar}>
      {!svg && <p>Abriendo…</p>}
      <Hoja {...anotar} cajas={cajas} dudosos={dudosos} senalado={senalado}>
        <div ref={musica} className="musica" />
      </Hoja>
      {posicion && !eligiendo && <span className="numero">{posicion.pagina} / {posicion.paginas}</span>}
      {posicion && eligiendo && (
        <div className="grupo paginas">
          <button aria-label="Página anterior" disabled={posicion.pagina <= 1} onClick={() => pasar(-1)}>‹</button>
          <output>{posicion.pagina} / {posicion.paginas}</output>
          <button aria-label="Página siguiente" disabled={posicion.pagina >= posicion.paginas} onClick={() => pasar(1)}>›</button>
        </div>
      )}
    </main>
  )
}
