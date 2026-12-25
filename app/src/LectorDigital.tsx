import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { leerCajas, type Caja } from './anclas'
import { Hoja } from './Hoja'
import { abrir, dibujar } from './motor'
import { leerPartes, pentagramasVisibles } from './partes'
import { ladoTocado, type PropsVista } from './vista'
import { useMedidas } from './useMedidas'

interface Props extends PropsVista {
  musicxml: string
  dudosos: string[]
}

export function LectorDigital({ musicxml, dudosos, lectura, alLeer, alFallar, alCronometrar, ...anotar }: Props) {
  const [zona, medidas] = useMedidas<HTMLElement>()
  const musica = useRef<HTMLDivElement>(null)
  const [posicion, setPosicion] = useState<{ pagina: number; paginas: number; carga: number }>()
  const [svg, setSvg] = useState('')
  const [cajas, setCajas] = useState<Caja[]>([])
  const { tamano, semitonos, partes } = lectura
  const todas = useMemo(() => leerPartes(musicxml), [musicxml])
  const compas = useRef(lectura.compas)

  useEffect(() => {
    if (!medidas) return
    let vigente = true
    abrir(musicxml, { ...medidas, tamano, semitonos, partes }, compas.current).then(
      ({ pagina, paginas, ms }) => {
        if (!vigente) return
        setPosicion((p) => ({ pagina, paginas, carga: (p?.carga ?? 0) + 1 }))
        alCronometrar({ preparar: ms })
      },
      (e: Error) => vigente && alFallar(e.message),
    )
    return () => { vigente = false }
    // alFallar y alCronometrar no cambian lo que se dibuja.
  }, [musicxml, medidas, tamano, semitonos, partes])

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

  function pasar(paso: number) {
    setPosicion((p) => {
      const pagina = p && Math.min(p.paginas, Math.max(1, p.pagina + paso))
      return p && pagina !== p.pagina ? { ...p, pagina: pagina! } : p
    })
  }

  return (
    <main ref={zona} onClick={(e) => anotar.herramienta === 'leer' && pasar(ladoTocado(e))}>
      {!svg && <p>Abriendo…</p>}
      <Hoja {...anotar} cajas={cajas} dudosos={dudosos}>
        <div ref={musica} className="musica" />
      </Hoja>
      {posicion && <span className="numero">{posicion.pagina} / {posicion.paginas}</span>}
    </main>
  )
}
