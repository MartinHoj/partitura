import { App as Nativa } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { useEffect, useState } from 'react'
import { Biblioteca } from './Biblioteca'
import { Lector } from './Lector'
import { sincronizarSola } from './sincro'

/** La obra abierta vive en el historial, así el botón Atrás vuelve a la biblioteca. */
const obraAbierta = (): string | undefined => (history.state as { obra?: string } | null)?.obra

export function App() {
  const [id, setId] = useState(obraAbierta)

  useEffect(sincronizarSola, [])

  useEffect(() => {
    const alNavegar = () => setId(obraAbierta())
    window.addEventListener('popstate', alNavegar)
    if (!Capacitor.isNativePlatform()) return () => window.removeEventListener('popstate', alNavegar)
    const atras = Nativa.addListener('backButton', () => {
      const dialogo = document.querySelector<HTMLDialogElement>('dialog[open]')
      const modo = document.querySelector<HTMLButtonElement>('[data-atras]')
      if (dialogo) dialogo.close()
      else if (modo) modo.click()
      else if (obraAbierta()) history.back()
      else void Nativa.minimizeApp()
    })
    return () => {
      window.removeEventListener('popstate', alNavegar)
      void atras.then((a) => a.remove())
    }
  }, [])

  function abrir(obra: string) {
    history.pushState({ obra }, '')
    setId(obra)
  }

  return id ? <Lector key={id} id={id} alVolver={() => history.back()} /> : <Biblioteca alAbrir={abrir} />
}
