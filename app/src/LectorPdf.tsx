import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Caja } from './anclas'
import { Cargando } from './Cargando'
import { DarLaNota } from './DarLaNota'
import { Hoja, type Anotar } from './Hoja'
import { medirLamina, type MedidaDeLamina } from './lamina'
import { elegirCorte } from './mitades'
import { abrirPdf, type Pdf } from './pdf'
import { useMedidas, type Medidas } from './useMedidas'
import { usePedal } from './usePedal'
import { ladoTocado, type PropsVista } from './vista'

interface Props extends PropsVista {
  contenido: ArrayBuffer
}

interface Lamina extends MedidaDeLamina {
  pagina: number
  canvas: HTMLCanvasElement
  /** El lugar que había para mostrarla. */
  zona: Medidas
}

const altoALaVista = ({ alto, recorte }: Lamina) => Math.floor((recorte.y1 - recorte.y0) * alto)

function Pagina({ lamina, anotar }: { lamina: Lamina; anotar: Anotar }) {
  const papel = useRef<HTMLDivElement>(null)
  const { pagina, ancho, alto, recorte, canvas } = lamina
  useLayoutEffect(() => papel.current!.replaceChildren(canvas), [canvas])
  const cajas = useMemo<Caja[]>(() => [{ compas: `p${pagina}`, pentagrama: 0, x: 0, y: 0, ancho, alto }], [pagina, ancho, alto])
  return (
    <div className="recorte" style={{ width: Math.floor((recorte.x1 - recorte.x0) * ancho), height: altoALaVista(lamina) }}>
      {/* La hoja mide siempre lo mismo que la página entera, aunque sobresalga: así las marcas no cambian de lugar. */}
      <Hoja {...anotar} cajas={cajas} style={{ width: ancho, height: alto, left: -recorte.x0 * ancho, top: -recorte.y0 * alto }}>
        <div ref={papel} className="papel" />
      </Hoja>
    </div>
  )
}

export function LectorPdf({ contenido, lectura, alLeer, alFallar, alCronometrar, enElFinal, alPasarse, conNota, media, ...anotar }: Props) {
  const [zona, medidas] = useMedidas<HTMLElement>()
  const dibujadas = useRef(new Map<string, Promise<HTMLCanvasElement>>())
  const anterior = useRef<Lamina>(undefined)
  const [pdf, setPdf] = useState<Pdf>()
  const [lamina, setLamina] = useState<Lamina>()
  const [siguiente, setSiguiente] = useState<Lamina>()
  /** La página que ya deja ver arriba la que sigue. */
  const [mitad, setMitad] = useState<number>()
  const { paginaPdf: pagina, zoomPdf: zoom, sinMargenes } = lectura
  // Mientras se anota, el recorte no cambia: la hoja se correría debajo del dedo.
  const marcas = useRef(anotar.marcas)
  if (anotar.herramienta === 'leer') marcas.current = anotar.marcas
  const claveDeMarcas = sinMargenes ? marcas.current.map((m) => `${m.id} ${m.tramos[0]?.puntos[0]?.x} ${m.tramos[0]?.puntos[0]?.y}`).join() : ''
  const desdeElFinal = useRef(enElFinal)

  useEffect(() => {
    let abierto: Pdf | undefined
    let vigente = true
    abrirPdf(contenido).then(
      (p) => {
        abierto = p
        if (!vigente) return p.cerrar()
        setPdf(p)
        if (desdeElFinal.current) alLeer({ paginaPdf: p.paginas })
      },
      (e: Error) => vigente && alFallar(e.message),
    )
    return () => {
      vigente = false
      abierto?.cerrar()
      dibujadas.current.clear()
    }
  }, [contenido])

  useEffect(() => {
    if (!pdf || !medidas) return
    let vigente = true
    const inicio = performance.now()

    function dibujar(n: number, ancho: number): Promise<HTMLCanvasElement> {
      const clave = `${n} ${ancho}`
      const hoja = dibujadas.current.get(clave) ?? pdf!.dibujar(n, ancho, window.devicePixelRatio || 1)
      // Vuelve a ponerla última: si no, se descartaría una que se acaba de usar.
      dibujadas.current.delete(clave)
      dibujadas.current.set(clave, hoja)
      hoja.catch(() => dibujadas.current.delete(clave))
      // Alcanza con la hoja actual, la anterior y la siguiente.
      for (const vieja of dibujadas.current.keys()) if (dibujadas.current.size > 3) dibujadas.current.delete(vieja)
      return hoja
    }

    async function preparar(n: number): Promise<Lamina> {
      const medida = await medirLamina(pdf!, n, medidas!, { zoomPdf: zoom, sinMargenes }, marcas.current, media)
      return { pagina: n, ...medida, canvas: await dibujar(n, medida.ancho), zona: medidas! }
    }

    const n = Math.min(pagina, pdf.paginas)
    const actual = preparar(n)
    const otra = n < pdf.paginas ? actual.then(() => preparar(n + 1)) : Promise.resolve(undefined)
    otra.then((l) => vigente && setSiguiente(l), () => {})
    // Al volver a una página a medias hacen falta las dos juntas, para que no se la vea entera un instante.
    Promise.all([actual, mitad === n ? otra : undefined]).then(
      ([l]) => {
        if (!vigente) return
        setLamina(l)
        requestAnimationFrame(() => alCronometrar({ pagina: performance.now() - inicio }))
      },
      () => vigente && alFallar(`No se pudo mostrar la página ${pagina}.`),
    )
    return () => { vigente = false }
  }, [pdf, medidas, pagina, zoom, sinMargenes, claveDeMarcas, media])

  useLayoutEffect(() => {
    if (!lamina) return
    const z = zona.current!
    const antes = anterior.current
    anterior.current = lamina
    if (!antes) {
      if (desdeElFinal.current) z.scrollTop = z.scrollHeight
      desdeElFinal.current = false
      return
    }
    if (antes.pagina !== lamina.pagina) z.scrollTop = antes.pagina < lamina.pagina ? 0 : z.scrollHeight
    // Al girar la tablet, si se veía entera, se muestra desde el principio.
    else if (antes.zona !== lamina.zona && altoALaVista(antes) <= antes.zona.alto) z.scrollTop = 0
    else if (antes.ancho !== lamina.ancho) {
      // Agrandar o recortar mantiene en el centro lo que se estaba mirando.
      const y = (z.scrollTop + z.clientHeight / 2) / antes.alto + antes.recorte.y0
      const x = (z.scrollLeft + z.clientWidth / 2) / antes.ancho + antes.recorte.x0
      z.scrollTop = (y - lamina.recorte.y0) * lamina.alto - z.clientHeight / 2
      z.scrollLeft = (x - lamina.recorte.x0) * lamina.ancho - z.clientWidth / 2
    }
  }, [lamina])

  const corte = useMemo(() => {
    if (!media || !lamina?.renglones || !siguiente?.renglones || siguiente.pagina !== lamina.pagina + 1) return undefined
    // Si la página no entra completa, se avanza de a tramos.
    if (Math.max(altoALaVista(lamina), altoALaVista(siguiente)) > lamina.zona.alto) return undefined
    return elegirCorte(lamina.renglones, siguiente.renglones, altoALaVista(lamina))
  }, [media, lamina, siguiente])
  const aMedias = corte && mitad === lamina!.pagina

  /** Avanza lo que falta ver de la hoja y recién después cambia de página. */
  function pasar(paso: -1 | 0 | 1) {
    const z = zona.current!
    if (!pdf || !lamina || !paso) return
    const falta = paso > 0 ? z.scrollHeight - z.clientHeight - z.scrollTop : z.scrollTop
    if (falta > 8) return z.scrollBy({ top: paso * Math.min(falta, z.clientHeight * 0.85) })
    if (paso > 0 && corte && !aMedias) return setMitad(lamina.pagina)
    if (paso < 0 && aMedias) return setMitad(undefined)
    const otra = lamina.pagina + paso
    if (otra >= 1 && otra <= pdf.paginas) {
      if (paso < 0) setMitad(otra)
      alLeer({ paginaPdf: otra })
    }
    // Con una página en camino, todavía no se sabe si es el borde.
    else if (lamina.pagina === pagina) alPasarse?.(paso)
  }

  usePedal(pasar)

  return (
    <div className="marco">
      <main ref={zona} className={media ? 'rollo desdeArriba' : 'rollo'} onClick={(e) => anotar.herramienta === 'leer' && pasar(ladoTocado(e))}>
        {!lamina && <Cargando texto="Abriendo…" />}
        {lamina && <Pagina lamina={lamina} anotar={anotar} />}
        {aMedias && (
          <div className="arriba" style={{ height: corte.corte }}>
            <div style={{ height: corte.hasta }}><Pagina lamina={siguiente!} anotar={anotar} /></div>
          </div>
        )}
      </main>
      {conNota && lamina && <DarLaNota lectura={lectura} alLeer={alLeer} />}
      {pdf && lamina && <span className="numero">{lamina.pagina}{aMedias && `–${lamina.pagina + 1}`} / {pdf.paginas}</span>}
    </div>
  )
}
