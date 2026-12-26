import { useEffect, useState, type ReactNode } from 'react'
import { Cargando } from './Cargando'
import { convertir } from './conversion'
import { irAGoogle, olvidarCredencial, type Vuelta } from './ingresoWeb'
import { guardarParaSinInternet } from './instalar'
import { LogoAnimado } from './LogoAnimado'
import { activar, cambiarLlave, estaActiva, haySincro, pedirLlave, Rechazo, sigueAutorizada } from './sincro'
import { desdeElInicio, enIPhone, guardarIngreso, leerIngreso } from './web'

const SIN_COPIA = 'sin-copia'

/** Cambia la credencial de Google por una llave. Una sola vez, aunque React repita el efecto. */
let entrando: Promise<void> | undefined
const entrar = (credencial: string) => (entrando ??= pedirLlave(credencial).then((ingreso) => {
  guardarIngreso(ingreso)
  cambiarLlave(ingreso)
}))

/** Ya usa la copia en línea, o ya dijo que no. */
const copiaDecidida = () => !haySincro || estaActiva() || localStorage.getItem(SIN_COPIA) === leerIngreso()?.cuenta

function explicar(e: unknown): string {
  if (e instanceof Rechazo && e.estado === 403) return 'Esta cuenta no está autorizada. Pedile acceso a quien te pasó el enlace, o probá con otra.'
  if (e instanceof TypeError) return 'No hay conexión. Para ingresar la primera vez hace falta internet.'
  return e instanceof Error ? e.message : String(e)
}

type Paso = 'inicio' | 'afuera' | 'entrando' | 'copia' | 'adentro'

/** En la web, la app se abre después de ingresar con una cuenta autorizada. Después anda sin internet. */
export function Puerta({ vuelta, children }: { vuelta?: Vuelta; children: ReactNode }) {
  const [paso, setPaso] = useState<Paso>(() =>
    vuelta?.credencial && !(vuelta.convertir && leerIngreso()) ? 'entrando'
      : leerIngreso() ? 'adentro'
        : enIPhone() && !desdeElInicio() && !vuelta ? 'inicio' : 'afuera')
  const [aviso, setAviso] = useState(vuelta?.falla)

  useEffect(() => {
    if (paso !== 'entrando') return
    entrar(vuelta!.credencial!).then(
      () => setPaso(copiaDecidida() ? 'adentro' : 'copia'),
      (e: unknown) => {
        olvidarCredencial()
        setAviso(explicar(e))
        setPaso('afuera')
      },
    )
  }, [paso])

  useEffect(() => {
    if (paso !== 'adentro') return
    // Le pide al navegador que no borre la biblioteca si falta espacio.
    void navigator.storage?.persist?.()
    guardarParaSinInternet()
    if (vuelta?.convertir) void convertir(...vuelta.convertir)
    const ingreso = leerIngreso()!
    void sigueAutorizada(ingreso.llave).then((si) => {
      // Con una obra abierta no se interrumpe: se vuelve a mirar la próxima vez.
      if (si || leerIngreso()?.llave !== ingreso.llave || (history.state as { obra?: string } | null)?.obra) return
      guardarIngreso(undefined)
      setAviso('Hay que ingresar de nuevo. Tus obras siguen guardadas en este navegador.')
      setPaso('afuera')
    })
  }, [paso])

  const decidir = (usar: boolean) => {
    if (usar) void activar()
    else localStorage.setItem(SIN_COPIA, leerIngreso()!.cuenta)
    setPaso('adentro')
  }

  if (paso === 'adentro') return children
  if (paso === 'entrando') return <div className="app"><Cargando texto="Ingresando…" /></div>
  return (
    <div className="puerta">
      <main>
        {paso === 'afuera' ? <LogoAnimado /> : <img src="icono.svg" alt="" width="84" height="84" />}
        {paso === 'inicio' ? (
          <>
            <h1>Primero, agregala al inicio</h1>
            <p>Así queda como una app. Además, Safari puede borrar tus obras si pasás una semana sin abrir la página, y desde el ícono no lo hace.</p>
            <ol>
              <li>Tocá <b>Compartir</b>. Si no lo ves, está en el menú que se abre al lado de la dirección.</li>
              <li>Elegí <b>Agregar a inicio</b>. Puede estar en <b>Ver más</b>.</li>
              <li>Abrí Partitura desde su ícono e ingresá ahí.</li>
            </ol>
            <button onClick={() => setPaso('afuera')}>Seguir en el navegador</button>
          </>
        ) : paso === 'copia' ? (
          <>
            <h1>¿Usar la copia en línea?</h1>
            <p>Guarda sola tus obras, anotaciones y listas, y trae las de tus otros dispositivos. Conviene: si se borran los datos del navegador, no las perdés.</p>
            <p>Se puede cambiar después, en <b>Copias</b>.</p>
            <button className="principal" onClick={() => decidir(true)}>Usar la copia en línea</button>
            <button onClick={() => decidir(false)}>Ahora no</button>
          </>
        ) : (
          <>
            <h1>Entrar a Partitura</h1>
            {aviso ? <p role="alert">{aviso}</p> : <p>Usá la cuenta de Google que te autorizaron.</p>}
            <button className="principal" onClick={() => void irAGoogle().catch((e: unknown) => setAviso(explicar(e)))}>Continuar con Google</button>
            <a className="boton" href="../">Qué es Partitura</a>
          </>
        )}
      </main>
    </div>
  )
}
