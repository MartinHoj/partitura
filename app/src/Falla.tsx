import { explicar } from './errores'
import { SinMicrofono } from './grabador'
import { abrirPermisos } from './salidasDeSonido'

/** Un error a la vista. Si falta el permiso del micrófono, también cómo darlo. */
export function Falla({ error }: { error: unknown }) {
  const permiso = error instanceof SinMicrofono && error.porPermiso
  return (
    <>
      <p role="alert">{explicar(error)}{permiso && abrirPermisos && ' Tocá el botón, entrá en Permisos y permitilo.'}</p>
      {permiso && abrirPermisos && <div className="fila"><button onClick={() => void abrirPermisos!()}>Abrir los permisos</button></div>}
    </>
  )
}
