import { useEffect, useRef, useState } from 'react'
import { Hoja, type Herramienta, type Trazo } from './Hoja'
import { abrir, dibujar } from './motor'

const EJEMPLO = 'ejemplos/himno-a-la-alegria.musicxml'

export function App() {
  const zona = useRef<HTMLElement>(null)
  const [medidas, setMedidas] = useState<{ ancho: number; alto: number }>()
  const [musicxml, setMusicxml] = useState<string>()
  const [tamano, setTamano] = useState(45)
  const [semitonos, setSemitonos] = useState(0)
  const [paginas, setPaginas] = useState(0)
  const [pagina, setPagina] = useState(1)
  const [version, setVersion] = useState(0)
  const [svg, setSvg] = useState('')
  const [herramienta, setHerramienta] = useState<Herramienta>('leer')
  const [trazos, setTrazos] = useState<Trazo[]>([])
  const [error, setError] = useState<string>()
  const [tiempos, setTiempos] = useState({ abrir: 0, pagina: 0, demoras: [] as number[] })
  const [verTiempos, setVerTiempos] = useState(false)

  useEffect(() => {
    fetch(EJEMPLO).then((r) => r.text()).then(setMusicxml, () => setError('No se pudo abrir el ejemplo.'))
    let espera = 0
    const observador = new ResizeObserver(([e]) => {
      clearTimeout(espera)
      const { width, height } = e!.contentRect
      espera = window.setTimeout(() => setMedidas({ ancho: Math.floor(width), alto: Math.floor(height) }), 120)
    })
    observador.observe(zona.current!)
    return () => observador.disconnect()
  }, [])

  useEffect(() => {
    if (!musicxml || !medidas) return
    let vigente = true
    abrir(musicxml, { ...medidas, tamano, semitonos }).then(
      (r) => {
        if (!vigente) return
        setError(undefined)
        setPaginas(r.paginas)
        setPagina((p) => Math.min(p, r.paginas))
        setVersion((v) => v + 1)
        setTiempos((t) => ({ ...t, abrir: r.ms }))
      },
      (e: Error) => vigente && setError(e.message),
    )
    return () => { vigente = false }
  }, [musicxml, medidas, tamano, semitonos])

  useEffect(() => {
    if (!version) return
    let vigente = true
    const inicio = performance.now()
    dibujar(pagina).then(
      (r) => {
        if (!vigente) return
        setSvg(r.svg)
        requestAnimationFrame(() => setTiempos((t) => ({ ...t, pagina: performance.now() - inicio })))
      },
      (e: Error) => vigente && setError(e.message),
    )
    return () => { vigente = false }
  }, [pagina, version])

  async function elegir(archivo?: File) {
    if (!archivo) return
    if (/\.(mxl|pdf)$/i.test(archivo.name)) return setError('Esta prueba solo abre MusicXML sin comprimir (.musicxml o .xml).')
    setTrazos([])
    setPagina(1)
    setSemitonos(0)
    setMusicxml(await archivo.text())
  }

  const ordenadas = tiempos.demoras.toSorted((a, b) => a - b)
  const percentil = (p: number) => Math.round(ordenadas[Math.floor((ordenadas.length - 1) * p)] ?? 0)

  return (
    <div className="app">
      <header>
        <div className="grupo" role="group" aria-label="Herramienta">
          {([['leer', 'Leer'], ['resaltador', 'Resaltar'], ['lapiz', 'Lápiz']] as const).map(([id, nombre]) => (
            <button key={id} aria-pressed={herramienta === id} onClick={() => setHerramienta(id)}>{nombre}</button>
          ))}
          <button disabled={!trazos.length} onClick={() => setTrazos((t) => t.slice(0, -1))}>Deshacer</button>
        </div>
        <div className="grupo" role="group" aria-label="Tono">
          <button aria-label="Bajar un semitono" disabled={semitonos <= -12} onClick={() => setSemitonos((s) => s - 1)}>−</button>
          <output>{semitonos ? `${semitonos > 0 ? '+' : '−'}${Math.abs(semitonos)} st` : 'Tono original'}</output>
          <button aria-label="Subir un semitono" disabled={semitonos >= 12} onClick={() => setSemitonos((s) => s + 1)}>+</button>
        </div>
        <div className="grupo" role="group" aria-label="Tamaño">
          <button aria-label="Achicar" disabled={tamano <= 25} onClick={() => setTamano((t) => t - 5)}>A−</button>
          <button aria-label="Agrandar" disabled={tamano >= 80} onClick={() => setTamano((t) => t + 5)}>A+</button>
        </div>
        <label className="boton">
          Abrir
          <input type="file" onChange={(e) => { void elegir(e.target.files?.[0]); e.target.value = '' }} />
        </label>
        <button aria-pressed={verTiempos} onClick={() => setVerTiempos((v) => !v)}>Tiempos</button>
      </header>
      <main ref={zona}>
        {error && <p role="alert">{error}</p>}
        {!svg && !error && <p>Abriendo…</p>}
        {svg && (
          <Hoja
            svg={svg}
            herramienta={herramienta}
            trazos={trazos}
            alTrazar={(t) => setTrazos((ts) => [...ts, t])}
            alPasar={(paso) => setPagina((p) => Math.min(paginas, Math.max(1, p + paso)))}
            alMedir={(d) => setTiempos((t) => ({ ...t, demoras: [...t.demoras, ...d].slice(-2000) }))}
          />
        )}
        {paginas > 0 && <span className="numero">{pagina} / {paginas}</span>}
        {verTiempos && (
          <dl className="tiempos">
            <dt>Preparar partitura</dt><dd>{Math.round(tiempos.abrir)} ms</dd>
            <dt>Mostrar página</dt><dd>{Math.round(tiempos.pagina)} ms</dd>
            <dt>Demora del trazo</dt>
            <dd>{ordenadas.length ? `${percentil(0.5)} ms, peor 5%: ${percentil(0.95)} ms` : 'resaltá algo'}</dd>
          </dl>
        )}
      </main>
    </div>
  )
}
