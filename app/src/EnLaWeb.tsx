import { useState } from 'react'
import { olvidarCredencial } from './ingresoWeb'
import { useInstalar, useSinInternet } from './instalar'
import { desactivar, devolver } from './sincro'
import { desdeElInicio, enIPhone, guardarIngreso, leerIngreso } from './web'

/** En Ajustes, lo que solo existe en el navegador: agregarla al inicio y salir de la cuenta. */
export function EnLaWeb() {
  const lista = useSinInternet()
  const instalar = useInstalar()
  const [saliendo, setSaliendo] = useState(false)

  async function salir() {
    setSaliendo(true)
    const llave = leerIngreso()?.llave
    await desactivar()
    if (llave) await devolver(llave)
    guardarIngreso(undefined)
    olvidarCredencial()
    location.replace(new URL('./', document.baseURI))
  }

  return (
    <section>
      <h2>En este navegador</h2>
      <p>{lista ? 'Lista para usar sin internet.' : 'Guardándose para usar sin internet…'}</p>
      {enIPhone() && !desdeElInicio() && <p>Para que Safari no borre tus obras, tocá <b>Compartir</b> y <b>Agregar a inicio</b>, e ingresá desde el ícono.</p>}
      <p>Si salís, las obras quedan guardadas acá para cuando vuelvas a entrar con la misma cuenta.</p>
      <div className="fila">
        {instalar && <button onClick={instalar}>Agregar al inicio</button>}
        <button disabled={saliendo} onClick={() => void salir()}>Salir de la cuenta</button>
      </div>
    </section>
  )
}
