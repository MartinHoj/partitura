import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { leerCajas, masCercana, type Caja } from './anclas'
import { Cargando } from './Cargando'
import { DarLaNota } from './DarLaNota'
import { Hoja, type Anotar } from './Hoja'
import { abrir, buscarPagina, dibujar } from './motor'
import { elegirCorte, type Renglon } from './mitades'
import { compasDibujado, leerPartes, pentagramasVisibles, silenciosJuntos } from './partes'
import { ladoTocado, vistaDe, type PropsVista } from './vista'
import { useMedidas } from './useMedidas'
import { usePedal } from './usePedal'

interface Props extends PropsVista {
  musicxml: string
  dudosos: string[]
  /** El compás que se escucha o que se está eligiendo. La página lo sigue. */
  senalado?: string
  tramo?: [number, number]
  /** Tocar la música elige un compás. Los costados siguen pasando de página, salvo que se esté eligiendo. */
  alTocarCompas?: (compas: string) => void
  eligiendo?: boolean
  /** Las notas para mirar, por su identificador: fuera de su registro o desafinadas. */
  pintadas?: Set<string>
}

interface PropsPagina {
  svg: string
  /** Cuál es cada pentagrama en la partitura completa. */
  numeros: number[]
  alUbicar: (cajas: Caja[], renglones: Renglon[]) => void
  anotar: Anotar & { dudosos: string[]; senalado?: string; tramo?: [number, number] }
  pintadas?: Set<string>
}

function Pagina({ svg, numeros, alUbicar, anotar, pintadas }: PropsPagina) {
  const musica = useRef<HTMLDivElement>(null)
  const [cajas, setCajas] = useState<Caja[]>([])
  useLayoutEffect(() => {
    const m = musica.current!
    m.innerHTML = svg
    const nuevas = leerCajas(m, numeros)
    setCajas(nuevas)
    const { top } = m.getBoundingClientRect()
    alUbicar(nuevas, [...m.querySelectorAll('g.system')].map((s) => s.getBoundingClientRect()).map((r) => ({ arriba: r.top - top, abajo: r.bottom - top })))
  }, [svg])
  useLayoutEffect(() => {
    for (const n of musica.current!.querySelectorAll('g.note')) n.classList.toggle('pintada', !!pintadas?.has(n.id))
  }, [svg, pintadas])
  return <Hoja {...anotar} cajas={cajas}><div ref={musica} className="musica" /></Hoja>
}

export function LectorDigital({ musicxml, dudosos, alTocarCompas, eligiendo, lectura, alLeer, alFallar, alCronometrar, enElFinal, alPasarse, conNota, media, pintadas, ...anotar }: Props) {
  const [zona, medidas] = useMedidas<HTMLElement>()
  const [posicion, setPosicion] = useState<{ pagina: number; paginas: number; carga: number }>()
  const [hoja, setHoja] = useState<{ pagina: number; svg: string }>()
  const [siguiente, setSiguiente] = useState<{ pagina: number; svg: string }>()
  const [cajas, setCajas] = useState<Caja[]>([])
  const [renglones, setRenglones] = useState<{ actual: Renglon[]; siguiente: Renglon[] }>({ actual: [], siguiente: [] })
  /** La página que ya deja ver arriba la que sigue. */
  const [mitad, setMitad] = useState<number>()
  const dibujadas = useRef(new Map<string, ReturnType<typeof dibujar>>())
  const { tamano, semitonos, partes, ocultos } = lectura
  const todas = useMemo(() => leerPartes(musicxml), [musicxml])
  const numeros = useMemo(() => pentagramasVisibles(todas, partes), [todas, partes])
  // Un silencio largo de una partichella se dibuja en un solo compás: lo que se señala está ahí.
  const juntos = useMemo(() => silenciosJuntos(musicxml, ocultos), [musicxml, ocultos])
  const senalado = anotar.senalado && compasDibujado(anotar.senalado, juntos)
  const tramo = anotar.tramo?.map((n) => Number(compasDibujado(`c${n}`, juntos).slice(1))) as [number, number] | undefined
  const compas = useRef(lectura.compas)
  /** El compás que suena, mientras la página lo sigue. Dar vuelta la página a mano lo suelta. */
  const siguiendo = useRef<string>(undefined)
  const desdeElFinal = useRef(enElFinal)

  useEffect(() => {
    if (!medidas) return
    let vigente = true
    abrir(musicxml, vistaDe(medidas, lectura), siguiendo.current ?? compas.current).then(
      ({ pagina, paginas, ms }) => {
        if (!vigente) return
        setMitad(undefined)
        setPosicion((p) => ({ pagina: desdeElFinal.current ? paginas : pagina, paginas, carga: (p?.carga ?? 0) + 1 }))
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
    const { pagina, paginas, carga } = posicion
    const traer = (n: number) => {
      const clave = `${carga} ${n}`
      const pedida = dibujadas.current.get(clave) ?? dibujar(n)
      dibujadas.current.delete(clave)
      dibujadas.current.set(clave, pedida)
      pedida.catch(() => dibujadas.current.delete(clave))
      // Alcanza con la página actual, la anterior y la siguiente.
      for (const vieja of dibujadas.current.keys()) if (dibujadas.current.size > 3) dibujadas.current.delete(vieja)
      return pedida
    }
    const actual = traer(pagina)
    const otra = media && pagina < paginas ? traer(pagina + 1).then(({ svg }) => ({ pagina: pagina + 1, svg })) : Promise.resolve(undefined)
    otra.then((h) => vigente && setSiguiente(h), () => {})
    // Al volver a una página a medias hacen falta las dos juntas, para que no se la vea entera un instante.
    Promise.all([actual, mitad === pagina ? otra : undefined]).then(
      ([r]) => {
        if (!vigente) return
        setHoja({ pagina, svg: r.svg })
        requestAnimationFrame(() => alCronometrar({ pagina: performance.now() - inicio }))
      },
      (e: Error) => vigente && alFallar(e.message),
    )
    return () => { vigente = false }
  }, [posicion, media])

  function recordar(cual: string) {
    compas.current = cual
    alLeer({ compas: cual })
  }

  function traerLoQueSuena(nuevas: Caja[]) {
    const cual = siguiendo.current
    if (!cual || nuevas.some((c) => c.compas === cual)) return
    buscarPagina(cual).then((pagina) => siguiendo.current === cual && pagina && setPosicion((p) => p && { ...p, pagina }), () => undefined)
  }

  function ubicar(nuevas: Caja[], actual: Renglon[]) {
    setCajas(nuevas)
    setRenglones((r) => ({ ...r, actual }))
    desdeElFinal.current = false
    // Mientras se armaba esta hoja pudo haber pasado a otro compás.
    traerLoQueSuena(nuevas)
    // El compás recordado cambia solo al salir de su página: así, agrandar y achicar vuelve al mismo lugar.
    const primero = nuevas[0]?.compas
    if (primero && !nuevas.some((c) => c.compas === compasDibujado(compas.current, juntos))) recordar(primero)
  }

  const corte = useMemo(
    () => (media && medidas && hoja && siguiente?.pagina === hoja.pagina + 1 ? elegirCorte(renglones.actual, renglones.siguiente, medidas.alto) : undefined),
    [media, medidas, hoja, siguiente, renglones],
  )
  const aMedias = corte && mitad === hoja!.pagina

  useEffect(() => {
    const sonaba = siguiendo.current
    siguiendo.current = eligiendo ? undefined : senalado
    // Al dejar de escuchar se sigue leyendo desde ahí.
    if (sonaba && !siguiendo.current) recordar(sonaba)
    traerLoQueSuena(cajas)
    // Dar vuelta la página a mano no la trae de vuelta: recién la mueve el compás siguiente, o terminar de elegir.
  }, [senalado, eligiendo])

  function pasar(paso: -1 | 0 | 1) {
    if (!posicion || !paso) return
    if (hoja?.pagina === posicion.pagina) {
      if (paso > 0 && corte && !aMedias) return setMitad(posicion.pagina)
      if (paso < 0 && aMedias) return setMitad(undefined)
    }
    const pagina = posicion.pagina + paso
    if (pagina >= 1 && pagina <= posicion.paginas) {
      siguiendo.current = undefined
      if (paso < 0) setMitad(pagina)
      setPosicion({ ...posicion, pagina })
    } else if (hoja) alPasarse?.(paso)
  }

  usePedal(pasar)

  function tocar(e: MouseEvent<HTMLElement>) {
    if (anotar.herramienta !== 'leer' || (e.target as Element).closest('button')) return
    const lado = eligiendo ? 0 : ladoTocado(e)
    if (lado || !alTocarCompas) return pasar(lado)
    const r = e.currentTarget.getBoundingClientRect()
    const caja = masCercana({ x: e.clientX - r.left, y: e.clientY - r.top }, cajas)
    if (caja) alTocarCompas(caja.compas)
  }

  const comun = { ...anotar, dudosos, senalado, tramo }
  return (
    <main ref={zona} onClick={tocar}>
      {!hoja && <Cargando texto="Abriendo…" />}
      {hoja && <Pagina svg={hoja.svg} numeros={numeros} alUbicar={ubicar} anotar={comun} pintadas={pintadas} />}
      {/* La que sigue se dibuja antes de mostrarla: hay que medirla para saber dónde cortar. */}
      {media && hoja && siguiente?.pagina === hoja.pagina + 1 && (
        <div className="arriba" style={aMedias ? { height: corte.corte } : { visibility: 'hidden', height: 0 }}>
          <div style={{ height: aMedias ? corte.hasta : 0 }}>
            <div className="completa" style={{ height: medidas?.alto }}>
              <Pagina svg={siguiente.svg} numeros={numeros} alUbicar={(_, r) => setRenglones((antes) => ({ ...antes, siguiente: r }))} anotar={comun} pintadas={pintadas} />
            </div>
          </div>
        </div>
      )}
      {conNota && hoja && <DarLaNota musicxml={musicxml} compas={cajas[0]?.compas} lectura={lectura} alLeer={alLeer} />}
      {posicion && !eligiendo && <span className="numero">{posicion.pagina}{aMedias && `–${posicion.pagina + 1}`} / {posicion.paginas}</span>}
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
