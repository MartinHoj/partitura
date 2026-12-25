import { Capacitor, registerPlugin } from '@capacitor/core'
import type { PorDonde } from './atraso'

interface Plugin {
  salidas(): Promise<{ cable: boolean; bluetooth: boolean }>
  abrirPermisos(): Promise<void>
}

const Sonido = registerPlugin<Plugin>('Sonido')
const enAndroid = Capacitor.getPlatform() === 'android'

/** Fuera de Android no se sabe. */
export async function porDondeSuena(): Promise<PorDonde | undefined> {
  if (!enAndroid) return undefined
  const { cable, bluetooth } = await Sonido.salidas()
  return cable ? 'cable' : bluetooth ? 'bluetooth' : 'parlante'
}

export const abrirPermisos = enAndroid ? () => Sonido.abrirPermisos() : undefined
