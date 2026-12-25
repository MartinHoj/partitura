import { useEffect, useMemo, useRef, useState } from 'react'
import { AvisoDeConversion, PedidoDeConversion } from './AvisosDeConversion'
import { Ayuda } from './Ayuda'
import { useConversion } from './conversion'
import { compasesDudosos } from './corregir'
import { Corrector } from './Corrector'
import * as datos from './datos'
import { versionesDe, type Contenido, type Lectura, type Marca, type Obra, type Version } from './datos'
import { Escucha, type Mando } from './Escucha'
import { EscrituraDeTexto } from './EscrituraDeTexto'
import type { Herramienta, Trazo } from './Hoja'
import { identificar } from './importar'
import { hayIngreso } from './ingreso'
import type { Tema } from './instructivo'
import { LectorDigital } from './LectorDigital'
import { LectorPdf } from './LectorPdf'
import { PanelDePartes } from './PanelDePartes'
import { ocultar } from './partes'
import { SIMBOLOS, type Simbolo } from './simbolos'
import type { Tiempos } from './vista'

export const NOMBRE_VERSION: Record<Version, string> = { pdf: 'PDF', digital: 'Digital' }

const HERRAMIENTAS: [Herramienta, string][] = [
  ['resaltador', 'Resaltar'], ['lapiz', 'Lápiz'], ['texto', 'Texto'], ['simbolo', 'Símbolo'], ['borrador', 'Borrar'],
]
export const MAX_SEMITONOS = 24
const TAMANO = {
  pdf: { campo: 'zoomPdf', min: 1, max: 3, paso: 0.25 },
  digital: { campo: 'tamano', min: 25, max: 80, paso: 5 },
} as const

/** Una marca nueva no tiene antes; una borrada no tiene después. */
interface Paso { antes?: Marca; despues?: Marca }

export const nombrarSemitonos = (n: number) => (n ? `${n > 0 ? '+' : '−'}${Math.abs(n)} st` : 'Original')

export function Lector({ id, alVolver }: { id: string; alVolver: () => void }) {
  const [obra, setObra] = useState<Obra>()
  const [error, setError] = useState<string>()
  const [marcas, setMarcas] = useState<Marca[]>([])

  useEffect(() => {
    let vigente = true
    Promise.all([datos.leerObra(id), datos.leerMarcas(id)]).then(
      ([o, m]) => {
        if (!vigente) return
        setObra(o)
        setMarcas(m)
        if (!o) setError('Esta obra ya no está en la biblioteca.')
      },
      () => vigente && setError('No se pudo abrir la obra.'),
    )
    return () => { vigente = false }
  }, [id])

  const lista = useConversion(id)?.paso === 'lista'
  useEffect(() => {
    if (lista) datos.leerObra(id).then((o) => o && setObra(o), () => undefined)
  }, [id, lista])

  usePantallaEncendida()

  if (obra) return <Atril obra={obra} setObra={setObra} marcas={marcas} setMarcas={setMarcas} alVolver={alVolver} />
  return (
    <div className="app">
      <header><button onClick={alVolver}>Volver</button></header>
      {error ? <p role="alert">{error}</p> : <p>Abriendo…</p>}
    </div>
  )
}

const REGULADORES = { crescendo: { nombre: 'Crescendo', puntos: '26,4 2,14 26,24' }, diminuendo: { nombre: 'Diminuendo', puntos: '2,4 26,14 2,24' } }
const NOMBRES = { ...SIMBOLOS, ...REGULADORES }

function Icono({ simbolo }: { simbolo: Simbolo }) {
  if (simbolo === 'crescendo' || simbolo === 'diminuendo') {
    return <svg width="28" height="28" aria-hidden="true"><polyline points={REGULADORES[simbolo].puntos} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
  }
  return <svg width="28" height="28" viewBox="-430 -430 860 860" aria-hidden="true"><path d={SIMBOLOS[simbolo].trazo} fill="currentColor" /></svg>
}

/** Los símbolos para elegir. Van encima de la música, para que no se corra de lugar. */
function Simbolos({ elegido, alElegir }: { elegido: Simbolo; alElegir: (s: Simbolo) => void }) {
  return (
    <div className="globo" role="group" aria-label="Qué símbolo">
      {(Object.keys(NOMBRES) as Simbolo[]).map((s) => (
        <button key={s} aria-label={NOMBRES[s].nombre} aria-pressed={elegido === s} onClick={() => alElegir(s)}><Icono simbolo={s} /></button>
      ))}
    </div>
  )
}

interface PropsAtril {
  obra: Obra
  setObra: (o: Obra) => void
  marcas: Marca[]
  setMarcas: (cambio: (m: Marca[]) => Marca[]) => void
  alVolver: () => void
}

function Atril({ obra, setObra, marcas, setMarcas, alVolver }: PropsAtril) {
  const [lectura, setLectura] = useState(obra.lectura)
  const [contenido, setContenido] = useState<{ version: Version; datos: Contenido }>()
  const [herramienta, setHerramienta] = useState<Herramienta>('leer')
  const [ultima, setUltima] = useState<Herramienta>('resaltador')
  const [simbolo, setSimbolo] = useState<Simbolo>('respiracion')
  const [eligiendo, setEligiendo] = useState(false)
  const [escribiendo, setEscribiendo] = useState<Trazo | Marca>()
  const [verPartes, setVerPartes] = useState(false)
  const [corrigiendo, setCorrigiendo] = useState(false)
  const [escuchando, setEscuchando] = useState(false)
  const [sonando, setSonando] = useState<string>()
  const mando = useRef<Mando>(null)
  /** Al ocultar compases se toca el primero y después el último. */
  const [ocultando, setOcultando] = useState<{ primero?: string }>()
  const [hechos, setHechos] = useState<Paso[]>([])
  const [error, setError] = useState<string>()
  const [tiempos, setTiempos] = useState<Tiempos>({})
  const [demoras, setDemoras] = useState<number[]>([])
  const [verTiempos, setVerTiempos] = useState(false)
  const [pidiendo, setPidiendo] = useState(false)
  const [enAyuda, setEnAyuda] = useState(false)
  const conversion = useConversion(obra.id)
  const { version } = lectura

  useEffect(() => {
    datos.guardarLectura(obra.id, lectura).catch(() => setError('No se pudo guardar por dónde ibas.'))
  }, [obra.id, lectura])

  useEffect(() => {
    let vigente = true
    setHechos([])
    setTiempos({})
    setError(undefined)
    datos.leerArchivo(obra.id, version).then(
      (c) => vigente && setContenido({ version, datos: typeof c === 'string' ? identificar(c) : c }),
      (e: Error) => vigente && setError(e.message),
    )
    return () => { vigente = false }
  }, [obra.id, version])

  const alLeer = (cambio: Partial<Lectura>) => setLectura((l) => ({ ...l, ...cambio }))

  function aplicar({ antes, despues }: Paso) {
    const id = (antes ?? despues)!.id
    setMarcas((ms) => [...ms.filter((m) => m.id !== id), ...(despues ? [despues] : [])].sort((a, b) => a.creada - b.creada))
    const guardado = despues ? datos.guardarMarca(despues) : datos.borrarMarca(antes!)
    guardado.catch(() => setError('No se pudo guardar la marca. Revisá si queda espacio en la tablet.'))
  }

  function hacer(paso: Paso) {
    aplicar(paso)
    setHechos((h) => [...h, paso])
  }

  function deshacer() {
    const ultimo = hechos.at(-1)
    if (!ultimo) return
    aplicar({ antes: ultimo.despues, despues: ultimo.antes })
    setHechos((h) => h.slice(0, -1))
  }

  const crear = (t: Trazo) => hacer({ despues: { ...t, id: crypto.randomUUID(), obraId: obra.id, version, creada: Date.now() } })

  function escribir(texto: string) {
    const m = escribiendo!
    setEscribiendo(undefined)
    if (!('id' in m)) return texto && crear({ ...m, contenido: texto })
    if (texto !== m.contenido) hacer({ antes: m, despues: texto ? { ...m, contenido: texto } : undefined })
  }

  function elegir(h: Herramienta) {
    setHerramienta(h)
    if (h !== 'leer') setUltima(h)
    // Al volver a anotar sigue el símbolo de antes. La lista se abre tocando su botón.
    setEligiendo(h === 'simbolo' && herramienta !== 'leer' && !eligiendo)
  }

  const { campo, min, max, paso } = TAMANO[version]
  const tamano = lectura[campo]
  const { semitonos } = lectura

  const versiones = versionesDe(obra)
  const digital = contenido?.version === 'digital' && version === 'digital' ? contenido.datos as string : undefined

  // Solo una conversión puede leer mal: lo que viene de otro programa ya está revisado.
  const dudosos = useMemo(
    () => (digital && obra.salteadas ? compasesDudosos(new DOMParser().parseFromString(digital, 'application/xml')).filter((c) => !obra.revisados?.includes(c)) : []),
    [digital, obra.salteadas, obra.revisados],
  )

  function revisar(revisados: string[]) {
    setObra({ ...obra, revisados })
    datos.editarObra(obra.id, { revisados }).catch(() => setError('No se pudo guardar la revisión.'))
  }

  function elegirOculto(compas: string) {
    if (!ocultando?.primero) return setOcultando({ primero: compas })
    const [a, b] = [ocultando.primero, compas].map((c) => Number(c.slice(1))) as [number, number]
    const ocultos = ocultar(lectura.ocultos, a, b)
    setOcultando(undefined)
    if (ocultos.length === 1 && ocultos[0]![0] === 1 && ocultos[0]![1] >= contarCompases(digital!)) return setError('Tiene que quedar algún compás a la vista.')
    setError(undefined)
    alLeer({ ocultos })
  }

  const vista = {
    lectura,
    herramienta,
    simbolo,
    marcas: marcas.filter((m) => m.version === version),
    alLeer,
    alFallar: setError,
    alCronometrar: (t: Tiempos) => setTiempos((ts) => ({ ...ts, ...t })),
    alTrazar: crear,
    alMover: (antes: Marca, { tramos }: Trazo) => hacer({ antes, despues: { ...antes, tramos } }),
    alEscribir: setEscribiendo,
    alBorrar: (antes: Marca) => hacer({ antes }),
    alMedir: (d: number[]) => setDemoras((ds) => [...ds, ...d].slice(-2000)),
  }

  /** La ayuda se abre en lo que se está usando. */
  const tema: Tema = corrigiendo ? 'corregir'
    : ocultando ? 'ocultar'
    : escuchando ? 'escuchar'
    : herramienta !== 'leer' ? 'anotar'
    : conversion ? 'convertir'
    : verPartes && digital ? 'tono'
    : 'leer'

  const ordenadas = demoras.toSorted((a, b) => a - b)
  const percentil = (p: number) => Math.round(ordenadas[Math.floor((ordenadas.length - 1) * p)] ?? 0)

  return (
    <div className="app">
      <header>
        <div className="fila">
          <button aria-label="Volver a la biblioteca" onClick={alVolver}>←</button>
          <h1>{obra.titulo}</h1>
          {versiones.length > 1 && !corrigiendo && (
            <div className="grupo" role="group" aria-label="Versión">
              {versiones.map((v) => (
                <button key={v} aria-pressed={v === version} onClick={() => alLeer({ version: v })}>{NOMBRE_VERSION[v]}</button>
              ))}
            </div>
          )}
          {hayIngreso && !conversion && !versiones.includes('digital') && <button onClick={() => setPidiendo(true)}>Convertir</button>}
          {digital && !corrigiendo && !ocultando && !escuchando && herramienta === 'leer' && <button onClick={() => setEscuchando(true)}>Escuchar</button>}
          <button aria-pressed={verTiempos} onClick={() => setVerTiempos((v) => !v)}>Tiempos</button>
          <button onClick={() => setEnAyuda(true)}>Ayuda</button>
        </div>
        {corrigiendo ? null : ocultando ? (
          <div className="fila">
            <button data-atras onClick={() => setOcultando(undefined)}>Cancelar</button>
            <p role="status">{ocultando.primero ? `Desde el compás ${ocultando.primero.slice(1)}. Ahora tocá el último.` : 'Tocá el primer compás que querés ocultar.'}</p>
          </div>
        ) : escuchando && digital ? (
          <Escucha musicxml={digital} lectura={lectura} mando={mando} alLeer={alLeer} alPasar={setSonando} alCerrar={() => setEscuchando(false)} />
        ) : herramienta === 'leer' ? (
          <div className="fila">
            <button onClick={() => elegir(ultima)}>Anotar</button>
            <div className="grupo" role="group" aria-label="Tamaño">
              <button aria-label="Achicar" disabled={tamano <= min} onClick={() => alLeer({ [campo]: tamano - paso })}>A−</button>
              <button aria-label="Agrandar" disabled={tamano >= max} onClick={() => alLeer({ [campo]: tamano + paso })}>A+</button>
            </div>
            {version === 'digital' && (
              <>
                <div className="grupo" role="group" aria-label="Tono">
                  <button aria-label="Bajar un semitono" disabled={semitonos <= -MAX_SEMITONOS} onClick={() => alLeer({ semitonos: semitonos - 1 })}>−</button>
                  <output>{nombrarSemitonos(semitonos)}</output>
                  <button aria-label="Subir un semitono" disabled={semitonos >= MAX_SEMITONOS} onClick={() => alLeer({ semitonos: semitonos + 1 })}>+</button>
                </div>
                <button aria-pressed={verPartes} onClick={() => setVerPartes((v) => !v)}>Tono y partes</button>
                <button title={dudosos.length ? 'Compases para revisar' : undefined} onClick={() => setCorrigiendo(true)}>Corregir{dudosos.length > 0 && ` (${dudosos.length})`}</button>
              </>
            )}
          </div>
        ) : (
          <div className="fila">
            <button className="principal" data-atras onClick={() => elegir('leer')}>Listo</button>
            <div className="grupo" role="group" aria-label="Herramienta">
              {HERRAMIENTAS.map(([h, nombre]) => (
                <button key={h} aria-label={nombre} aria-pressed={herramienta === h} onClick={() => elegir(h)}>{nombre}{h === 'simbolo' && <Icono simbolo={simbolo} />}</button>
              ))}
            </div>
            <button aria-label="Deshacer" disabled={!hechos.length} onClick={deshacer}>↶</button>
          </div>
        )}
        {eligiendo && <Simbolos elegido={simbolo} alElegir={(s) => { setSimbolo(s); setEligiendo(false) }} />}
        {!corrigiendo && !ocultando && !escuchando && herramienta === 'leer' && verPartes && digital && (
          <PanelDePartes musicxml={digital} lectura={lectura} alLeer={alLeer} alOcultarCompases={() => { setVerPartes(false); setOcultando({}) }} />
        )}
      </header>
      <AvisoDeConversion obra={obra} alVer={() => alLeer({ version: 'digital' })} alReintentar={() => setPidiendo(true)} />
      {escribiendo && <EscrituraDeTexto inicial={escribiendo.contenido ?? ''} alCerrar={escribir} />}
      {enAyuda && <Ayuda tema={tema} alCerrar={() => setEnAyuda(false)} />}
      {pidiendo && <PedidoDeConversion obra={obra} alCerrar={() => setPidiendo(false)} />}
      {error && <p role="alert">{error}</p>}
      {corrigiendo && digital && (
        <Corrector
          obra={obra}
          musicxml={digital}
          compas={lectura.compas}
          alCambiar={(d) => setContenido({ version: 'digital', datos: d })}
          alRevisar={revisar}
          alCerrar={(compas) => { alLeer({ compas }); setCorrigiendo(false) }}
        />
      )}
      {!corrigiendo && contenido?.version === version && (typeof contenido.datos === 'string'
        ? (
          <LectorDigital
            {...vista}
            musicxml={contenido.datos}
            dudosos={dudosos}
            senalado={ocultando ? ocultando.primero : sonando}
            eligiendo={!!ocultando}
            alTocarCompas={ocultando ? elegirOculto : escuchando ? (c) => mando.current?.irA(c) : undefined}
          />
        )
        : <LectorPdf {...vista} contenido={contenido.datos} />)}
      {verTiempos && (
        <dl className="tiempos">
          {tiempos.preparar !== undefined && <><dt>Preparar partitura</dt><dd>{Math.round(tiempos.preparar)} ms</dd></>}
          <dt>Mostrar página</dt><dd>{Math.round(tiempos.pagina ?? 0)} ms</dd>
          <dt>Demora del trazo</dt>
          <dd>{ordenadas.length ? `${percentil(0.5)} ms, peor 5%: ${percentil(0.95)} ms` : 'resaltá algo'}</dd>
        </dl>
      )}
    </div>
  )
}

const contarCompases = (musicxml: string) => new Set(musicxml.match(/<measure id="c\d+"/g)).size

/** Mientras se lee, la pantalla no se apaga. El permiso se pierde al salir de la app y hay que pedirlo de nuevo. */
function usePantallaEncendida() {
  useEffect(() => {
    let permiso: WakeLockSentinel | undefined
    let activa = true
    const pedir = async () => {
      if (document.visibilityState !== 'visible') return
      const nuevo = await navigator.wakeLock?.request('screen').catch(() => undefined)
      if (activa) permiso = nuevo
      else void nuevo?.release()
    }
    void pedir()
    document.addEventListener('visibilitychange', pedir)
    return () => {
      activa = false
      document.removeEventListener('visibilitychange', pedir)
      void permiso?.release()
    }
  }, [])
}
