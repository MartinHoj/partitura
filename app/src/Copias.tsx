import { useEffect, useRef, useState } from 'react'
import { Trabajando } from './Cargando'
import { guardarCopia, recuperarCopia, type Recuperado } from './copia'
import { explicar } from './errores'
import { crearSalida, type Guardado } from './salida'
import { activar, desactivar, haySincro, sincronizar, useSincro, type EstadoSincro } from './sincro'

const contar = (n: number, una: string, varias: string) => `${n} ${n === 1 ? una : varias}`

function resumir({ obras, marcas, listas, total }: Recuperado): string {
  if (!obras && !marcas && !listas) return `La copia tiene ${contar(total, 'obra', 'obras')} y ya estaba todo en la biblioteca.`
  const partes = [obras && contar(obras, 'obra', 'obras'), marcas && contar(marcas, 'anotación', 'anotaciones'), listas && contar(listas, 'lista', 'listas')].filter((p) => !!p) as string[]
  return `Se ${obras + marcas + listas === 1 ? 'recuperó' : 'recuperaron'} ${new Intl.ListFormat('es').format(partes)}.`
}

/** Hoy, en la hora de la tablet, para el nombre del archivo. */
function fecha(): string {
  const d = new Date()
  const dos = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())} ${dos(d.getHours())}.${dos(d.getMinutes())}`
}

function describir({ ocupada, ultima, aviso }: EstadoSincro): string {
  if (ocupada) return 'Sincronizando…'
  if (aviso) return aviso
  if (!ultima) return ''
  const d = new Date(ultima)
  const hoy = d.toDateString() === new Date().toDateString()
  return `Al día. Última vez: ${hoy ? 'hoy' : d.toLocaleDateString('es-AR', { day: 'numeric', month: 'long' })} a las ${d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })}.`
}

/** Las obras y anotaciones en línea, para tenerlas en más de un dispositivo. */
function EnLinea() {
  const estado = useSincro()
  const [ocupada, setOcupada] = useState(false)
  const [error, setError] = useState<string>()

  async function intentar(tarea: () => Promise<void>) {
    setOcupada(true)
    setError(undefined)
    await tarea().catch((e: unknown) => setError(e instanceof TypeError ? 'No hay conexión. Probá más tarde.' : explicar(e)))
    setOcupada(false)
  }
  const quieta = ocupada || estado.ocupada

  return (
    <section>
      <h2>Copia en línea</h2>
      <p>Guarda sola las obras, las anotaciones y las listas, y las lleva a tus otros dispositivos. Se usa con tu cuenta de Google.</p>
      {estado.activa && <p role="status">{describir(estado)}</p>}
      <div className="fila">
        {(!estado.activa || estado.vencida) && <button className="principal" disabled={quieta} onClick={() => void intentar(activar)}>{estado.vencida ? 'Ingresar' : 'Activar'}</button>}
        {estado.activa && !estado.vencida && <button disabled={quieta} onClick={() => void intentar(sincronizar)}>Sincronizar ahora</button>}
        {estado.activa && <button disabled={ocupada} onClick={() => void intentar(desactivar)}>Dejar de usar</button>}
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  )
}

export function Copias({ hayObras, alCerrar }: { hayObras: boolean; alCerrar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const [ocupada, setOcupada] = useState<string>()
  const [error, setError] = useState<string>()
  const [aviso, setAviso] = useState<string>()
  const [guardado, setGuardado] = useState<Guardado>()

  useEffect(() => {
    if (!dialogo.current!.open) dialogo.current!.showModal()
    dialogo.current!.focus()
  }, [])

  async function intentar(mensaje: string, tarea: () => Promise<void>) {
    setOcupada(mensaje)
    setError(undefined)
    setAviso(undefined)
    try {
      await tarea()
    } catch (e) {
      setError(explicar(e))
    }
    setOcupada(undefined)
  }

  const guardar = () => intentar('Guardando…', async () => {
    setGuardado(undefined)
    const salida = await crearSalida(`Partitura ${fecha()}.zip`, 'application/zip')
    try {
      await guardarCopia(salida.escribir, (hechas, total) => setOcupada(`Guardando… ${hechas} de ${total}`))
      const hecho = await salida.terminar()
      setGuardado(hecho)
      setAviso(hecho.lugar ? `La copia quedó en ${hecho.lugar}.` : 'La copia está lista para enviar.')
    } catch (e) {
      await salida.descartar()
      throw e
    }
  })

  const recuperar = (archivo?: File) => archivo && intentar('Recuperando…', async () => {
    setGuardado(undefined)
    setAviso(resumir(await recuperarCopia(new Uint8Array(await archivo.arrayBuffer()))))
  })

  return (
    <dialog ref={dialogo} tabIndex={-1} aria-label="Copias" onClose={alCerrar} onCancel={(e) => ocupada && e.preventDefault()}>
      <div className="confirmar">
        {haySincro && <EnLinea />}
        <h2>Copia en un archivo</h2>
        <p>Guarda todas las obras, anotaciones y listas en un solo archivo. Conviene tenerlo también fuera de este dispositivo.</p>
        <div className="fila">
          <button className={guardado ? '' : 'principal'} disabled={!!ocupada || !hayObras} onClick={() => void guardar()}>Guardar una copia</button>
          <label className={`boton ${ocupada ? 'ocupado' : ''}`}>
            Recuperar una copia
            <input type="file" disabled={!!ocupada} onChange={(e) => { void recuperar(e.target.files?.[0]); e.target.value = '' }} />
          </label>
        </div>
        {ocupada ? <Trabajando>{ocupada}</Trabajando> : aviso && <p role="status">{aviso}</p>}
        {guardado?.compartir && <div className="fila"><button className="principal" onClick={() => void intentar('Abriendo…', guardado.compartir!)}>Enviar a otro lugar</button></div>}
        {error && <p role="alert">{error}</p>}
        <div className="fila">
          <span className="espacio" />
          <button disabled={!!ocupada} onClick={() => dialogo.current!.close()}>Cerrar</button>
        </div>
      </div>
    </dialog>
  )
}
