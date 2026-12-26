import { useEffect, useRef, useState } from 'react'
import { Trabajando } from './Cargando'
import * as datos from './datos'
import { versionesDe, type Lista, type Obra, type Version } from './datos'
import { explicar } from './errores'
import { NOMBRE_VERSION } from './Lector'
import { crearSalida, type Guardado } from './salida'
import { limpiarNombre } from './texto'

interface Props {
  obra?: Obra
  /** Una lista entera, con sus obras. Solo sirve para quien usa Partitura. */
  lista?: { lista: Lista; obras: Obra[] }
  alCerrar: () => void
}

/** Manda una obra: en PDF para cualquiera, o completa para quien usa Partitura. */
export function Compartir({ obra, lista, alCerrar }: Props) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const versiones = obra ? versionesDe(obra) : []
  const [como, setComo] = useState<'pdf' | 'partitura'>(obra ? 'pdf' : 'partitura')
  const [version, setVersion] = useState<Version>(obra?.lectura.version ?? 'digital')
  const [marcas, setMarcas] = useState<Record<Version, number>>({ pdf: 0, digital: 0 })
  /** En el PDF que se imprime suelen querer verse. Al mandar la obra a otro, suelen ser personales. */
  const [conMarcas, setConMarcas] = useState({ pdf: true, partitura: false })
  const [ocupada, setOcupada] = useState<string>()
  const [error, setError] = useState<string>()
  const [guardado, setGuardado] = useState<Guardado>()
  const corte = useRef<AbortController>(undefined)
  const titulo = obra?.titulo ?? lista!.lista.nombre
  const obras = obra ? [obra] : lista!.obras

  useEffect(() => {
    if (!dialogo.current!.open) dialogo.current!.showModal()
    dialogo.current!.focus()
    void Promise.all(obras.map((o) => datos.leerMarcas(o.id))).then((todas) => {
      const de = (v: Version) => todas.flat().filter((m) => m.version === v).length
      setMarcas({ pdf: de('pdf'), digital: de('digital') })
    })
    return () => corte.current?.abort()
  }, [])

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

  const exportarPdf = (soloImprimir = false) => intentar('Preparando…', async () => {
    setGuardado(undefined)
    const { signal } = (corte.current = new AbortController())
    const { exportar, nombrar } = await import('./armarExportado')
    const pedido = { version, conMarcas: conMarcas.pdf && marcas[version] > 0 }
    const salida = await crearSalida(nombrar(obra!, pedido), 'application/pdf', { soloImprimir })
    try {
      await exportar(obra!.id, pedido, salida.escribir, (hechas, total) => setOcupada(`Página ${hechas} de ${total}…`), signal)
      const listo = await salida.terminar()
      signal.throwIfAborted()
      if (soloImprimir && listo.imprimir) await listo.imprimir()
      else setGuardado(listo)
    } catch (e) {
      await salida.descartar()
      throw e
    }
  })

  const mandar = () => intentar('Preparando…', async () => {
    const { signal } = (corte.current = new AbortController())
    const { armarCompartida } = await import('./compartida')
    const salida = await crearSalida(`${limpiarNombre(titulo)}.partitura`, 'application/octet-stream', { soloEnviar: true })
    try {
      await armarCompartida({
        obras: obras.map((o) => o.id), lista: lista?.lista, conMarcas: conMarcas.partitura, leer: datos.leerPaquete, escribir: salida.escribir, corte: signal,
        alAvanzar: (hechas, total) => total > 1 && setOcupada(`Obra ${Math.min(hechas + 1, total)} de ${total}…`),
      })
      const listo = await salida.terminar()
      signal.throwIfAborted()
      if (listo.lugar) setGuardado(listo)
      await listo.compartir?.()
    } catch (e) {
      await salida.descartar()
      throw e
    }
  })

  const enPdf = como === 'pdf'
  const armando = !!ocupada && !guardado
  const cuantas = enPdf ? marcas[version] : marcas.pdf + marcas.digital
  /** Cambiar lo que se pide deja sin efecto lo que ya se armó. */
  const elegir = (cambio: () => void) => () => { cambio(); setGuardado(undefined); setError(undefined) }
  const opcion = (texto: string, elegida: boolean, cambio: () => void) =>
    <button key={texto} aria-pressed={elegida} disabled={!!ocupada} onClick={elegir(cambio)}>{texto}</button>

  return (
    <dialog ref={dialogo} tabIndex={-1} aria-label={`Compartir ${titulo}`} onClose={alCerrar}>
      <div className="confirmar">
        <h2>Compartir “{titulo}”</h2>
        {obra && (
          <div className="opciones" role="group" aria-label="Para quién">
            {opcion('En PDF, para cualquiera', enPdf, () => setComo('pdf'))}
            {opcion('Para quien usa Partitura', !enPdf, () => setComo('partitura'))}
          </div>
        )}
        {enPdf ? <p>Arma un PDF para imprimirlo o mandarlo. El original no cambia.</p>
          : <p>{lista ? `Manda la lista con ${obras.length === 1 ? 'su obra' : `sus ${obras.length} obras`} en un archivo.` : `Manda ${versiones.length > 1 ? 'el PDF y la partitura digital' : versiones[0] === 'pdf' ? 'el PDF' : 'la partitura digital'} en un archivo.`} Quien lo toca {lista ? 'las' : 'la'} agrega a su Partitura. Tu tono, “Mi parte” y tus grabaciones no se mandan.</p>}
        {enPdf && versiones.length > 1 && (
          <div className="opciones" role="group" aria-label="Versión">
            {versiones.map((v) => opcion(NOMBRE_VERSION[v], v === version, () => setVersion(v)))}
          </div>
        )}
        {enPdf && version === 'digital' && <p>Sale en el tono y con las partes que tenés a la vista.</p>}
        {cuantas > 0 && (
          <div className="opciones" role="group" aria-label="Anotaciones">
            {opcion('Con anotaciones', conMarcas[como], () => setConMarcas({ ...conMarcas, [como]: true }))}
            {opcion('Sin anotaciones', !conMarcas[como], () => setConMarcas({ ...conMarcas, [como]: false }))}
          </div>
        )}
        {ocupada ? <Trabajando>{ocupada}</Trabajando> : guardado && <p role="status">{guardado.lugar ? `Quedó en ${guardado.lugar}.` : 'El PDF está listo para enviar.'}</p>}
        {error && <p role="alert">{error}</p>}
        <div className="fila">
          <span className="espacio" />
          <button onClick={() => (armando && enPdf ? corte.current?.abort() : dialogo.current!.close())}>{armando && enPdf ? 'Cancelar' : 'Cerrar'}</button>
          {enPdf && !guardado && <button disabled={!!ocupada} onClick={() => void exportarPdf(true)}>Imprimir</button>}
          {!enPdf ? <button className="principal" disabled={!!ocupada || !obras.length} onClick={() => void mandar()}>Enviar</button>
            : guardado?.compartir ? <button className="principal" disabled={!!ocupada} onClick={() => void intentar('Abriendo…', guardado.compartir!)}>Enviar</button>
              : <button className="principal" disabled={!!ocupada || !!guardado} onClick={() => void exportarPdf()}>Exportar</button>}
        </div>
      </div>
    </dialog>
  )
}
