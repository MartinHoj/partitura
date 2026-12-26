import { useEffect, useMemo, useRef, useState } from 'react'
import { adelantar, leerContenido } from './adelanto'
import type { PorDonde } from './atraso'
import { AvisoDeConversion, PedidoDeConversion } from './AvisosDeConversion'
import { leerAspecto } from './aspecto'
import { Ayuda } from './Ayuda'
import { Grabando, OirGrabacion } from './BarraDeGrabacion'
import { Cargando } from './Cargando'
import { useConversion } from './conversion'
import { compasesDudosos } from './corregir'
import { Corrector } from './Corrector'
import * as datos from './datos'
import { versionesDe, type Contenido, type Grabacion, type Lectura, type Marca, type Obra, type Version } from './datos'
import { Escucha, type Mando } from './Escucha'
import { EscrituraDeTexto } from './EscrituraDeTexto'
import { Grabaciones } from './Grabaciones'
import type { Herramienta, Trazo } from './Hoja'
import { identificar } from './importar'
import { hayIngreso } from './ingreso'
import type { Tema } from './instructivo'
import { LectorDigital } from './LectorDigital'
import { LectorPdf } from './LectorPdf'
import { Afinador } from './Afinador'
import { useCantadas } from './ComoTeQueda'
import { NombresDeVoces } from './NombresDeVoces'
import { PanelDePartes } from './PanelDePartes'
import { compasALaVista, hastaDonde, ocultar, silenciosJuntos } from './partes'
import { guardarRegistro, leerRegistro, notasAfuera } from './registro'
import { SacarPartichella } from './SacarPartichella'
import { SIMBOLOS, type Simbolo } from './simbolos'
import type { Entrada, Recorrido } from './recorrido'
import { medir } from './useMedidas'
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

/** Se están eligiendo compases. Falta el último si ya está el primero. */
export interface Eleccion { primero?: string }

/** Grabarse: elegir en la lista, grabar o escuchar una grabación. */
type Grabarse =
  | { paso: 'lista'; compas: string; aviso?: string }
  | { paso: 'graba'; compas: string; microfono: MediaStream; porDonde?: PorDonde }
  | { paso: 'oye'; compas: string; grabacion: Grabacion }

/** Una marca nueva no tiene antes; una borrada no tiene después. */
interface Paso { antes?: Marca; despues?: Marca }

export const nombrarSemitonos = (n: number) => (n ? `${n > 0 ? '+' : '−'}${Math.abs(n)} st` : 'Original')

interface PropsLector {
  id: string
  alVolver: () => void
  /** Si se abrió desde una lista: dónde está y cómo se pasa a la de al lado. */
  recorrido?: Recorrido
  entrada?: Entrada
  alPasar?: (obra: string, entrada: Entrada) => void
  /** Se abre para corregirla: es una partichella recién sacada. */
  paraCorregir?: boolean
  alAbrir: (obra: string, corregir: boolean) => void
}

export function Lector({ id, ...props }: PropsLector) {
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

  if (obra) return <Atril obra={obra} setObra={setObra} marcas={marcas} setMarcas={setMarcas} {...props} />
  return (
    <div className="app">
      <header><div className="fila"><button aria-label="Volver" onClick={props.alVolver}>←</button></div></header>
      {error ? <p role="alert">{error}</p> : <Cargando texto="Abriendo…" />}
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

interface PropsAtril extends Omit<PropsLector, 'id'> {
  obra: Obra
  setObra: (o: Obra) => void
  marcas: Marca[]
  setMarcas: (cambio: (m: Marca[]) => Marca[]) => void
}

function Atril({ obra, setObra, marcas, setMarcas, alVolver, recorrido, entrada, alPasar, paraCorregir = false, alAbrir }: PropsAtril) {
  const [lectura, setLectura] = useState<Lectura>(() => (entrada ? { ...obra.lectura, paginaPdf: 1, compas: '' } : obra.lectura))
  const [enElFinal, setEnElFinal] = useState(entrada === 'final')
  const [contenido, setContenido] = useState<{ version: Version; datos: Contenido }>()
  const [herramienta, setHerramienta] = useState<Herramienta>('leer')
  const [ultima, setUltima] = useState<Herramienta>('resaltador')
  const [simbolo, setSimbolo] = useState<Simbolo>('respiracion')
  const [eligiendo, setEligiendo] = useState(false)
  const [escribiendo, setEscribiendo] = useState<Trazo | Marca>()
  const [verPartes, setVerPartes] = useState(false)
  const [corrigiendo, setCorrigiendo] = useState(paraCorregir)
  const [cuadro, setCuadro] = useState<'nombres' | 'partichella'>()
  const [escuchando, setEscuchando] = useState(false)
  const [sonando, setSonando] = useState<string>()
  const mando = useRef<Mando>(null)
  const [grabarse, setGrabarse] = useState<Grabarse>()
  const [afinando, setAfinando] = useState(false)
  /** Las notas para repasar de la grabación que se escucha. */
  const [desafinadas, setDesafinadas] = useState<Set<string>>()
  /** Al repetir un tramo, igual que al ocultar: se toca el primer compás y después el último. */
  const [repitiendo, setRepitiendo] = useState<Eleccion>()
  /** Al ocultar compases se toca el primero y después el último. */
  const [ocultando, setOcultando] = useState<Eleccion>()
  const [hechos, setHechos] = useState<Paso[]>([])
  const [error, setError] = useState<string>()
  const [tiempos, setTiempos] = useState<Tiempos>({})
  const [demoras, setDemoras] = useState<number[]>([])
  const [verTiempos, setVerTiempos] = useState(false)
  const [pidiendo, setPidiendo] = useState(false)
  const [enAyuda, setEnAyuda] = useState(false)
  const conversion = useConversion(obra.id)
  const { version } = lectura
  const [registro, setRegistro] = useState(leerRegistro)

  useEffect(() => {
    datos.guardarLectura(obra.id, lectura).catch(() => setError('No se pudo guardar por dónde ibas.'))
  }, [obra.id, lectura])

  useEffect(() => {
    let vigente = true
    setHechos([])
    setTiempos({})
    setError(undefined)
    leerContenido(obra, version).then(
      (c) => vigente && setContenido({ version, datos: typeof c === 'string' ? identificar(c) : c }),
      (e: Error) => vigente && setError(e.message),
    )
    return () => { vigente = false }
  }, [obra.id, version])

  function alLeer(cambio: Partial<Lectura>) {
    setEnElFinal(false)
    setLectura((l) => ({ ...l, ...cambio }))
  }

  const siguiente = recorrido?.siguiente
  useEffect(() => {
    if (!siguiente || !contenido) return
    let reloj = 0
    const programar = () => {
      clearTimeout(reloj)
      // Espera un poco: primero está lo que se quiere leer ahora.
      reloj = window.setTimeout(() => {
        const zona = document.querySelector('main')
        if (zona) void adelantar(siguiente, medir(zona)).catch(() => undefined)
      }, 1200)
    }
    programar()
    window.addEventListener('resize', programar)
    return () => {
      clearTimeout(reloj)
      window.removeEventListener('resize', programar)
    }
  }, [siguiente, contenido])

  /** En una lista, después de la última página sigue la otra obra. Anotando o escuchando no, para no cortar lo que se hace. */
  function alPasarse(paso: 1 | -1) {
    const otra = paso > 0 ? recorrido?.siguiente : recorrido?.anterior
    if (otra) alPasar?.(otra, paso > 0 ? 'principio' : 'final')
  }

  function aplicar({ antes, despues }: Paso) {
    const id = (antes ?? despues)!.id
    setMarcas((ms) => [...ms.filter((m) => m.id !== id), ...(despues ? [despues] : [])].sort((a, b) => a.creada - b.creada))
    const guardado = despues ? datos.guardarMarca(despues) : datos.borrarMarca(antes!)
    guardado.catch(() => setError('No se pudo guardar la marca. Revisá si queda espacio en el dispositivo.'))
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
  const cantadas = useCantadas(digital, lectura, !!registro && (verPartes || !!lectura.conAfuera))
  const afuera = useMemo(() => (lectura.conAfuera && registro && cantadas ? notasAfuera(cantadas.notas, registro) : undefined), [lectura.conAfuera, registro, cantadas])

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
    const juntos = silenciosJuntos(digital!, lectura.ocultos)
    const dos = [ocultando.primero, compas]
    const ocultos = ocultar(lectura.ocultos, Math.min(...dos.map((c) => Number(c.slice(1)))), Math.max(...dos.map((c) => hastaDonde(c, juntos))))
    setOcultando(undefined)
    if (ocultos.length === 1 && ocultos[0]![0] === 1 && ocultos[0]![1] >= contarCompases(digital!)) return setError('Tiene que quedar algún compás a la vista.')
    setError(undefined)
    alLeer({ ocultos })
  }

  function nombrarVoces(nuevo: string | undefined) {
    setCuadro(undefined)
    if (!nuevo) return
    setContenido({ version: 'digital', datos: nuevo })
    datos.guardarCorreccion(obra.id, nuevo).catch(() => setError('No se pudieron guardar los nombres. Revisá si queda espacio en el dispositivo.'))
  }

  /** Se está grabando o escuchando algo: lo demás espera. */
  const conToma = afinando || (grabarse && grabarse.paso !== 'lista')
  const conSonido = escuchando || !!conToma

  const vista = {
    lectura,
    herramienta,
    simbolo,
    marcas: marcas.filter((m) => m.version === version),
    alLeer,
    alFallar: setError,
    enElFinal,
    media: !ocultando && !(conSonido && digital) && !!leerAspecto().mediaPagina,
    conNota: herramienta === 'leer' && !ocultando && (!conSonido || afinando) && !leerAspecto().sinNota,
    alPasarse: herramienta === 'leer' && !ocultando && !conSonido ? alPasarse : undefined,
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
    : afinando ? 'afinar'
    : grabarse ? 'grabar'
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
          <button aria-label={recorrido ? 'Volver a la lista' : 'Volver a la biblioteca'} onClick={alVolver}>←</button>
          {recorrido && <span className="puesto">{recorrido.puesto} de {recorrido.total}</span>}
          <h1 className={recorrido && entrada ? 'llega' : undefined}>{obra.titulo}</h1>
          {versiones.length > 1 && !corrigiendo && !conToma && (
            <div className="grupo" role="group" aria-label="Versión">
              {versiones.map((v) => (
                <button key={v} aria-pressed={v === version} onClick={() => alLeer({ version: v })}>{NOMBRE_VERSION[v]}</button>
              ))}
            </div>
          )}
          {hayIngreso && !conversion && !conToma && !versiones.includes('digital') && <button onClick={() => setPidiendo(true)}>Convertir</button>}
          {digital && !corrigiendo && !ocultando && !conSonido && herramienta === 'leer' && <button onClick={() => setEscuchando(true)}>Escuchar</button>}
          {digital && escuchando && !conToma && !repitiendo && <button onClick={() => setGrabarse({ paso: 'lista', compas: mando.current!.parar!() })}>Grabar</button>}
          {digital && escuchando && !conToma && !repitiendo && <button onClick={() => { mando.current!.parar!(); setAfinando(true) }}>Afinador</button>}
          <button aria-pressed={verTiempos} onClick={() => setVerTiempos((v) => !v)}>Tiempos</button>
          <button onClick={() => setEnAyuda(true)}>Ayuda</button>
        </div>
        {corrigiendo ? null : ocultando ? (
          <div className="fila">
            <button data-atras onClick={() => setOcultando(undefined)}>Cancelar</button>
            <p role="status">{ocultando.primero ? `Desde el compás ${ocultando.primero.slice(1)}. Ahora tocá el último.` : 'Tocá el primer compás que querés ocultar.'}</p>
          </div>
        ) : afinando ? (
          <Afinador alCerrar={() => setAfinando(false)} />
        ) : grabarse?.paso === 'graba' ? (
          <Grabando
            obraId={obra.id} musicxml={digital} lectura={lectura} compas={grabarse.compas} microfono={grabarse.microfono} porDonde={grabarse.porDonde}
            alPasar={setSonando} alTerminar={(aviso) => setGrabarse({ paso: 'lista', compas: grabarse.compas, aviso })}
          />
        ) : grabarse?.paso === 'oye' ? (
          <OirGrabacion
            key={grabarse.grabacion.id} musicxml={digital} grabacion={grabarse.grabacion} mando={mando} lectura={lectura} alLeer={alLeer} alPasar={setSonando} alPintar={setDesafinadas}
            alPracticar={(c) => { alLeer({ compas: c, sonido: { ...lectura.sonido, tramo: [Number(c.slice(1)), Number(c.slice(1))] } }); setGrabarse(undefined); setEscuchando(true) }}
            alCerrar={() => setGrabarse({ paso: 'lista', compas: grabarse.compas })}
          />
        ) : escuchando && digital ? (
          <Escucha musicxml={digital} lectura={lectura} mando={mando} alLeer={alLeer} alPasar={setSonando} eligiendo={repitiendo} alElegir={setRepitiendo} alCerrar={() => { setRepitiendo(undefined); setEscuchando(false) }} />
        ) : herramienta === 'leer' ? (
          <div className="fila corrida">
            <button onClick={() => elegir(ultima)}>Anotar</button>
            <div className="grupo" role="group" aria-label="Tamaño">
              <button aria-label="Achicar" disabled={tamano <= min} onClick={() => alLeer({ [campo]: tamano - paso })}>A−</button>
              <button aria-label="Agrandar" disabled={tamano >= max} onClick={() => alLeer({ [campo]: tamano + paso })}>A+</button>
            </div>
            {version === 'pdf' && <button aria-pressed={!!lectura.sinMargenes} onClick={() => alLeer({ sinMargenes: !lectura.sinMargenes })}>Sin márgenes</button>}
            {version === 'pdf' && <button onClick={() => setGrabarse({ paso: 'lista', compas: '' })}>Grabar</button>}
            {version === 'pdf' && <button onClick={() => setAfinando(true)}>Afinador</button>}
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
        {!corrigiendo && !ocultando && !conSonido && herramienta === 'leer' && verPartes && digital && (
          <PanelDePartes musicxml={digital} lectura={lectura} alLeer={alLeer} alOcultarCompases={() => { setVerPartes(false); setOcultando({}) }} alNombrar={() => setCuadro('nombres')} alSacarPartichella={() => setCuadro('partichella')} cantadas={cantadas} registro={registro} alMarcar={(r) => { guardarRegistro(r); setRegistro(r) }} />
        )}
      </header>
      <AvisoDeConversion obra={obra} alVer={() => alLeer({ version: 'digital' })} alReintentar={() => setPidiendo(true)} />
      {escribiendo && <EscrituraDeTexto inicial={escribiendo.contenido ?? ''} alCerrar={escribir} />}
      {enAyuda && <Ayuda tema={tema} alCerrar={() => setEnAyuda(false)} />}
      {grabarse?.paso === 'lista' && (
        <Grabaciones
          obra={obra}
          suena={digital && (lectura.sonido?.tramo ? nombrarTramo(lectura.sonido.tramo) : `desde el compás ${(grabarse.compas || compasALaVista('c1', lectura.ocultos)).slice(1)}`)}
          aviso={grabarse.aviso}
          alGrabar={(microfono, porDonde) => setGrabarse({ paso: 'graba', compas: grabarse.compas, microfono, porDonde })}
          alOir={(grabacion) => setGrabarse({ paso: 'oye', compas: grabarse.compas, grabacion })}
          alCerrar={() => setGrabarse((g) => (g?.paso === 'lista' ? undefined : g))}
        />
      )}
      {cuadro === 'nombres' && digital && <NombresDeVoces musicxml={digital} alCerrar={nombrarVoces} />}
      {cuadro === 'partichella' && digital && (
        <SacarPartichella obra={obra} musicxml={digital} lectura={lectura} marcas={marcas} dudosos={dudosos.length} alAbrir={alAbrir} alCerrar={() => setCuadro(undefined)} />
      )}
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
            senalado={ocultando ? ocultando.primero : repitiendo ? repitiendo.primero : sonando}
            tramo={escuchando && !repitiendo && grabarse?.paso !== 'oye' ? lectura.sonido?.tramo : undefined}
            pintadas={desafinadas ?? afuera}
            eligiendo={!!ocultando || !!repitiendo}
            alTocarCompas={ocultando ? elegirOculto : grabarse?.paso === 'graba' ? () => undefined : conSonido ? (c) => mando.current?.irA(c) : undefined}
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

const nombrarTramo = ([a, b]: [number, number]) => (a === b ? `el compás ${a}, una vez` : `del compás ${a} al ${b}, una vez`)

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
