import { App as Nativa } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { useEffect, useState } from 'react'
import { Biblioteca, type Pestana } from './Biblioteca'
import { Latido } from './Cargando'
import { Lector } from './Lector'
import { PaginaDeLista } from './PaginaDeLista'
import { alRecibir, cuandoNoHayCuadros, type Recibido } from './recibidos'
import { useRecorrido, type Entrada } from './recorrido'
import { sincronizarSola } from './sincro'

/** Dónde se está. Vive en el historial: el botón Atrás vuelve de la obra a la lista, y de la lista a la biblioteca. */
interface Lugar { obra?: string; lista?: string; pestana?: Pestana }
const lugarActual = () => (history.state ?? {}) as Lugar
const enBiblioteca = ({ obra, lista }: Lugar) => !obra && !lista

export function App() {
  const [lugar, setLugar] = useState(lugarActual)
  const [entrada, setEntrada] = useState<Entrada>()
  /** La última obra que se leyó. Al volver a la lista, queda a la vista. */
  const [leida, setLeida] = useState(lugar.obra)
  /** Una partichella recién guardada que se quiso corregir. */
  const [porCorregir, setPorCorregir] = useState<string>()
  const recorrido = useRecorrido(lugar.lista, lugar.obra)
  const [recibidos, setRecibidos] = useState<Recibido[]>([])
  const [recibiendo, setRecibiendo] = useState(false)

  useEffect(sincronizarSola, [])
  useEffect(() => alRecibir((r) => {
    setRecibiendo(false)
    if (r.archivos.length || r.fallas.length) setRecibidos((rs) => [...rs, r])
  }, () => setRecibiendo(true)), [])

  // Lo que llega de otra app se agrega desde la biblioteca.
  const llego = recibidos.length > 0
  useEffect(() => {
    if (!llego || enBiblioteca(lugar)) return
    return cuandoNoHayCuadros(() => {
      // Un campo a medio escribir se guarda al salir de él.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
      history.back()
    })
  }, [llego, lugar])

  useEffect(() => {
    const alNavegar = () => setLugar(lugarActual())
    window.addEventListener('popstate', alNavegar)
    if (!Capacitor.isNativePlatform()) return () => window.removeEventListener('popstate', alNavegar)
    const atras = Nativa.addListener('backButton', () => {
      const dialogo = document.querySelector<HTMLDialogElement>('dialog[open]')
      const modo = document.querySelector<HTMLButtonElement>('[data-atras]')
      if (dialogo) dialogo.close()
      else if (modo) modo.click()
      else if (!enBiblioteca(lugarActual())) history.back()
      else void Nativa.minimizeApp()
    })
    return () => {
      window.removeEventListener('popstate', alNavegar)
      void atras.then((a) => a.remove())
    }
  }, [])

  function ir(nuevo: Lugar, entrada?: Entrada, como: 'pushState' | 'replaceState' = 'pushState') {
    history[como](nuevo, '')
    setLugar(nuevo)
    setEntrada(entrada)
    setPorCorregir(undefined)
    if (nuevo.obra) setLeida(nuevo.obra)
  }
  const { lista } = lugar

  return (
    <>
      {lugar.obra ? (
        <Lector
          key={lugar.obra}
          id={lugar.obra}
          recorrido={recorrido}
          entrada={entrada}
          // Reemplaza el lugar: Atrás vuelve a la lista sin recorrer las obras una por una.
          alPasar={(obra, desde) => ir({ lista, obra }, desde, 'replaceState')}
          alVolver={() => history.back()}
          paraCorregir={porCorregir === lugar.obra}
          // Una partichella no es de la lista: Atrás vuelve a la obra de donde salió.
          alAbrir={(obra, corregir) => { ir({ obra }); if (corregir) setPorCorregir(obra) }}
        />
      ) : lista ? <PaginaDeLista key={lista} id={lista} venia={leida} alAbrir={(obra) => ir({ lista, obra }, 'principio')} alVolver={() => history.back()} />
        : <Biblioteca pestana={lugar.pestana} alCambiar={(pestana) => ir({ pestana }, undefined, 'replaceState')} alAbrirLista={(l) => { setLeida(undefined); ir({ lista: l }) }} alAbrir={(obra) => ir({ obra })} recibido={recibidos[0]} alTomar={() => setRecibidos((rs) => rs.slice(1))} />}
      {recibiendo ? <Espera key="recibiendo" texto="Recibiendo…" trabajando /> : llego && <Espera soloConCuadro texto="Llegó una partitura. Se abre cuando cierres este cuadro." />}
    </>
  )
}

/** Avisa, por encima de todo, si lo que llegó de otra app no se abre enseguida. */
function Espera({ texto, soloConCuadro, trabajando }: { texto: string; soloConCuadro?: boolean; trabajando?: boolean }) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const reloj = setTimeout(() => setVisible(!soloConCuadro || !!document.querySelector('dialog[open]')), 400)
    return () => clearTimeout(reloj)
  }, [])
  return visible && <p className="espera" role="status" popover="manual" ref={(e) => e?.showPopover?.()}>{trabajando && <Latido />}{texto}</p>
}
