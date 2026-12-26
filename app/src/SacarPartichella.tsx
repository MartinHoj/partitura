import { useEffect, useMemo, useRef, useState } from 'react'
import type { Eleccion } from './agregar'
import { Trabajando } from './Cargando'
import * as datos from './datos'
import type { Lectura, Marca, Obra } from './datos'
import { explicar } from './errores'
import { MAX_SEMITONOS } from './Lector'
import { leerCostumbre, miParteDe, miVozEn } from './miParte'
import { ObraRepetida } from './ObraRepetida'
import { leerPartes, proponerVoz, vocesDe } from './partes'
import { llevarMarcas, loQueFalta, sacarPartichella, type Partichella } from './partichella'
import { crearSalida } from './salida'
import { limpiarNombre } from './texto'
import { useDialogo } from './useDialogo'

interface Props {
  obra: Obra
  musicxml: string
  lectura: Lectura
  marcas: Marca[]
  /** Cuántos compases de la obra faltan revisar. */
  dudosos: number
  alAbrir: (obra: string, corregir: boolean) => void
  alCerrar: () => void
}

/** Arma la partitura de una sola voz: para guardarla como otra obra, corregirla o imprimirla. La obra no cambia. */
export function SacarPartichella({ obra, musicxml, lectura, marcas, dudosos, alAbrir, alCerrar }: Props) {
  const dialogo = useDialogo()
  const partes = useMemo(() => leerPartes(musicxml), [musicxml])
  const voces = useMemo(() => vocesDe(partes), [partes])
  const mia = useMemo(() => miVozEn(partes, miParteDe(lectura)), [partes, lectura])
  const [voz, setVoz] = useState(() => mia ?? proponerVoz(musicxml, voces, leerCostumbre().nombre)!)
  /** Lo que se cambió a mano. Lo demás sigue lo que le conviene a cada voz. */
  const [elegido, setElegido] = useState<{ acordes?: boolean; letra?: boolean; marcas?: boolean }>({})
  const [lista, setLista] = useState<Partichella>()
  const [ocupada, setOcupada] = useState<string>()
  const [error, setError] = useState<string>()
  const [repetida, setRepetida] = useState<{ obra: Obra; corregir: boolean }>()
  const corte = useRef<AbortController>(undefined)

  const canta = partes.find((p) => p.id === voz.parte)!.voces.length > 0
  const falta = useMemo(() => loQueFalta(musicxml, voz, canta), [musicxml, voz, canta])
  const suyas = useMemo(() => llevarMarcas(marcas, partes, voz, ''), [marcas, partes, voz])
  const conAcordes = elegido.acordes ?? falta.acordes === 'suyos'
  const conLetraAjena = falta.letraAjena && (elegido.letra ?? true)
  const conMarcas = suyas.length > 0 && (elegido.marcas ?? true)
  const titulo = `${obra.titulo} (${voz.nombre})`

  useEffect(() => () => corte.current?.abort(), [])

  useEffect(() => {
    setLista(undefined)
    // Primero se ve el cuadro: en una obra larga, armarla tarda un poco.
    const reloj = setTimeout(() => {
      try {
        setLista(sacarPartichella(musicxml, voz, { titulo, conAcordes, conLetraAjena }))
      } catch (e) {
        setError(explicar(e))
      }
    }, 60)
    return () => clearTimeout(reloj)
  }, [musicxml, voz, titulo, conAcordes, conLetraAjena])

  async function intentar(mensaje: string, tarea: () => Promise<void>) {
    setOcupada(mensaje)
    setError(undefined)
    try {
      await tarea()
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setError(explicar(e))
    }
    setOcupada(undefined)
  }

  /** En el mismo tono y con los mismos compases que tiene a la vista. */
  const suLectura = () => ({
    semitonos: Math.max(-MAX_SEMITONOS, Math.min(MAX_SEMITONOS, lectura.semitonos + (lectura.partes?.[voz.parte]?.semitonos ?? 0))),
    ocultos: lectura.ocultos,
  })

  const guardar = (corregir: boolean, aunqueEste = false) => intentar('Guardando…', async () => {
    const contenido = lista!.musicxml
    const igual = aunqueEste ? undefined : await datos.buscarIgual('digital', contenido)
    if (igual) return setRepetida({ obra: igual, corregir })
    const nueva = await datos.crearObra({ titulo, autor: obra.autor, version: 'digital', contenido })
    const octavaAbajo = voz === mia ? miParteDe(lectura).octavaAbajo : undefined
    await datos.guardarLectura(nueva.id, { ...nueva.lectura, ...suLectura(), tamano: lectura.tamano, miParte: { id: voz.parte, octavaAbajo } })
    if (conMarcas) for (const m of llevarMarcas(marcas, partes, voz, nueva.id)) await datos.guardarMarca(m)
    dialogo.current!.close()
    alAbrir(nueva.id, corregir)
  })

  const imprimir = () => intentar('Preparando…', async () => {
    const { signal } = (corte.current = new AbortController())
    const { exportarSuelta } = await import('./armarExportado')
    const salida = await crearSalida(`${limpiarNombre(titulo)}.pdf`, 'application/pdf', { soloImprimir: true })
    try {
      await exportarSuelta(
        { titulo, autor: obra.autor, musicxml: lista!.musicxml, lectura: suLectura(), marcas: conMarcas ? suyas : [] },
        salida.escribir, (hechas, total) => setOcupada(`Página ${hechas} de ${total}…`), signal,
      )
      const { imprimir: abrir, lugar } = await salida.terminar()
      signal.throwIfAborted()
      if (abrir) await abrir()
      else setError(`Este navegador no imprime directo. El PDF quedó en ${lugar}.`)
    } catch (e) {
      await salida.descartar()
      throw e
    }
  })

  function resolver(e: Eleccion) {
    const { obra: igual, corregir } = repetida!
    setRepetida(undefined)
    if (e === 'otra') void guardar(corregir, true)
    if (e !== 'la que tengo') return
    dialogo.current!.close()
    alAbrir(igual.id, corregir)
  }

  const tilde = (texto: string, valor: boolean, cambio: (si: boolean) => void) => (
    <label className="tilde">
      <input type="checkbox" checked={valor} disabled={!!ocupada} onChange={(e) => cambio(e.target.checked)} />
      {texto}
    </label>
  )
  const quieta = !lista || !!ocupada

  return (
    <dialog ref={dialogo} tabIndex={-1} aria-label="Partichella" className="ancho" onClose={alCerrar}>
      <div className="confirmar">
        <h2>Partichella</h2>
        <p>La partitura de una sola voz, en el tono que tenés puesto. La obra completa no cambia.</p>
        <div className="opciones" role="group" aria-label="De qué voz">
          {voces.map((v, i) => <button key={i} aria-pressed={v === voz} disabled={!!ocupada} onClick={() => { setElegido({}); setVoz(v) }}>{v.nombre}</button>)}
        </div>
        {(falta.letraAjena || falta.acordes || suyas.length > 0) && (
          <section>
            {falta.letraAjena && tilde('Con la letra de otra voz, donde cantan con el mismo ritmo', conLetraAjena, (letra) => setElegido({ ...elegido, letra }))}
            {falta.acordes && tilde('Con los acordes', conAcordes, (acordes) => setElegido({ ...elegido, acordes }))}
            {suyas.length > 0 && tilde('Con tus anotaciones de esa voz', conMarcas, (m) => setElegido({ ...elegido, marcas: m }))}
          </section>
        )}
        {!!lista?.sinLetra.length && <p role="status">{avisarSinLetra(lista.sinLetra)}</p>}
        {dudosos > 0 && <p role="status">A la obra {dudosos === 1 ? 'le queda un compás' : `le quedan ${dudosos} compases`} para revisar: conviene corregir{dudosos === 1 ? 'lo' : 'los'} antes.</p>}
        {ocupada && <Trabajando>{ocupada}</Trabajando>}
        {error && <p role="alert">{error}</p>}
        <div className="fila">
          <button onClick={() => (ocupada ? corte.current?.abort() : dialogo.current!.close())}>Cancelar</button>
          <span className="espacio" />
          <button disabled={quieta} onClick={() => void imprimir()}>Imprimir</button>
          <button disabled={quieta} onClick={() => void guardar(true)}>Guardar y corregir</button>
          <button className="principal" disabled={quieta} onClick={() => void guardar(false)}>Guardar</button>
        </div>
      </div>
      {repetida && <ObraRepetida obra={repetida.obra} que="esta partichella" unica alElegir={resolver} />}
    </dialog>
  )
}

const MUCHOS = 8

function avisarSinLetra(compases: number[]): string {
  if (compases.length > MUCHOS) return `En ${compases.length} compases canta con otro ritmo y quedan sin letra. La podés escribir en Corregir.`
  const lista = compases.length === 1 ? `el compás ${compases[0]}` : `los compases ${compases.slice(0, -1).join(', ')} y ${compases.at(-1)}`
  return `En ${lista} canta con otro ritmo y ${compases.length === 1 ? 'queda' : 'quedan'} sin letra. La podés escribir en Corregir.`
}
