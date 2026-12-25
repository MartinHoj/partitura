import { useEffect, useRef, useState } from 'react'
import { Latido } from './Cargando'
import { convertir, detener, minutosEstimados, olvidar, useConversion, type Estado } from './conversion'
import * as datos from './datos'
import type { Obra } from './datos'
import { abrirPdf } from './pdf'

/** "la página 3", "las páginas 3, 5 y 8" */
export function nombrarPaginas(paginas: number[]): string {
  if (paginas.length === 1) return `la página ${paginas[0]}`
  return `las páginas ${paginas.slice(0, -1).join(', ')} y ${paginas.at(-1)}`
}

/** Cómo va la conversión, en pocas palabras. */
export function resumir(estado: Estado): string {
  switch (estado.paso) {
    case 'espera': return 'En espera: primero termina otra obra'
    case 'preparando': return 'Preparando la conversión…'
    case 'convirtiendo': return estado.hechas < estado.total ? `Convirtiendo la página ${estado.hechas + 1} de ${estado.total}${estado.lento ? '. Va por el servidor de respaldo: unos 3 minutos cada una' : ''}` : 'Juntando las páginas…'
    case 'lista': return 'La partitura digital está lista'
    case 'falla': return 'No se pudo convertir'
  }
}

export function AvisoDeConversion({ obra, alVer, alReintentar }: { obra: Obra; alVer: () => void; alReintentar: () => void }) {
  const estado = useConversion(obra.id)
  if (!estado) return null
  const cerrar = () => olvidar(obra.id)
  return (
    <div className="aviso" role={estado.paso === 'falla' ? 'alert' : 'status'}>
      {(estado.paso === 'preparando' || estado.paso === 'convirtiendo') && <Latido />}
      <p>
        {estado.paso === 'falla' ? estado.mensaje : `${resumir(estado)}${estado.paso === 'lista' ? '.' : ''}`}
        {estado.paso === 'lista' && estado.salteadas.length > 0 && ` No se pudo leer ${nombrarPaginas(estado.salteadas)}: seguí con el PDF ahí.`}
      </p>
      {estado.paso === 'lista' && <><button className="principal" onClick={() => { cerrar(); alVer() }}>Ver</button><button onClick={cerrar}>Cerrar</button></>}
      {estado.paso === 'falla' && <><button className="principal" onClick={alReintentar}>Reintentar</button><button onClick={cerrar}>Cerrar</button></>}
      {(estado.paso === 'espera' || estado.paso === 'preparando' || estado.paso === 'convirtiendo') && <button onClick={() => detener(obra.id)}>Detener</button>}
    </div>
  )
}

/** Explica qué va a pasar antes de mandar el PDF afuera de la tablet. */
export function PedidoDeConversion({ obra, alCerrar }: { obra: Obra; alCerrar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const [paginas, setPaginas] = useState<{ total: number; faltan: number }>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    if (!dialogo.current!.open) dialogo.current!.showModal()
    void (async () => {
      const pdf = await abrirPdf((await datos.leerArchivo(obra.id, 'pdf')) as ArrayBuffer)
      const total = pdf.paginas
      pdf.cerrar()
      setPaginas({ total, faltan: total - (await datos.leerPaginas(obra.id)).length })
    })().catch((e: Error) => setError(e.message))
  }, [obra.id])

  const minutos = paginas && minutosEstimados(paginas.faltan)
  return (
    <dialog ref={dialogo} aria-label="Convertir a partitura digital" onClose={alCerrar}>
      <div className="confirmar">
        <strong>Convertir a partitura digital</strong>
        <p>Vas a poder cambiar el tono y agrandar la música. Puede tener errores: el PDF original queda siempre guardado.</p>
        <p>El PDF se manda a un servidor, que lo borra al terminar. {minutos && `Tarda alrededor de ${minutos === 1 ? 'un minuto' : `${minutos} minutos`}, y mientras tanto podés seguir leyendo.`}</p>
        {paginas && paginas.faltan < paginas.total && <p>Ya hay {paginas.total - paginas.faltan} de {paginas.total} páginas convertidas. Sigue desde ahí.</p>}
        <p>Con tu cuenta de Google se comprueba que tengas permiso.</p>
        {error && <p role="alert">{error}</p>}
        <div className="fila">
          <span className="espacio" />
          <button onClick={() => dialogo.current!.close()}>Cancelar</button>
          <button className="principal" disabled={!paginas} onClick={() => { void convertir(obra.id, paginas!.total); dialogo.current!.close() }}>Convertir</button>
        </div>
      </div>
    </dialog>
  )
}
