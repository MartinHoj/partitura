import { useSyncExternalStore } from 'react'

interface Pedido extends Event { prompt(): Promise<unknown> }

/** Chrome avisa cuándo la página se puede agregar al inicio. Safari no: ahí se hace a mano. */
let pedido: Pedido | undefined
let lista = false
const oyentes = new Set<() => void>()
const avisar = () => oyentes.forEach((o) => o())
const oir = (o: () => void) => {
  oyentes.add(o)
  return () => oyentes.delete(o)
}

addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  pedido = e as Pedido
  avisar()
})
addEventListener('appinstalled', () => {
  pedido = undefined
  avisar()
})

/** Guarda la app en el dispositivo, para abrirla sin internet. Una versión nueva entra al volver a abrirla. */
export function guardarParaSinInternet() {
  if (!('serviceWorker' in navigator)) return
  void navigator.serviceWorker.ready.then(() => { lista = true; avisar() })
  navigator.serviceWorker.register('sw.js').catch((e: unknown) => console.warn('No se pudo guardar la app para usarla sin internet.', e))
}

export const useSinInternet = () => useSyncExternalStore(oir, () => lista)

export function useInstalar(): (() => void) | undefined {
  const hay = useSyncExternalStore(oir, () => pedido)
  return hay && (() => {
    void hay.prompt()
    pedido = undefined // Cada pedido sirve una sola vez.
    avisar()
  })
}
