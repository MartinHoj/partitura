import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'

/** Lo que otra app abrió o compartió con Partitura, de una vez. */
export interface Recibido { archivos: File[]; fallas: string[] }

interface Plugin {
  tomar(): Promise<{ archivos: { nombre: string; ruta: string }[]; fallas: { nombre: string; motivo: string }[] }>
  soltar(): Promise<void>
  addListener(evento: 'recibido', alLlegar: () => void): Promise<PluginListenerHandle>
}

const Recibidos = registerPlugin<Plugin>('Recibidos')

async function tomar(): Promise<Recibido> {
  const { archivos, fallas } = await Recibidos.tomar()
  const leidos: File[] = []
  for (const { nombre, ruta } of archivos) {
    const copia = await fetch(Capacitor.convertFileSrc(ruta))
    if (!copia.ok) throw new Error('Falta la copia.')
    leidos.push(new File([await copia.blob()], nombre))
  }
  return { archivos: leidos, fallas: fallas.map((f) => (f.nombre ? `${f.nombre}: ${f.motivo}` : f.motivo)) }
}

/** Avisa cada vez que llega algo, también lo que abrió la app. Copiarlo puede tardar: `alEmpezar` avisa antes. */
export function alRecibir(atender: (r: Recibido) => void, alEmpezar: () => void): () => void {
  if (Capacitor.getPlatform() !== 'android') return () => undefined
  // De a uno: al soltar se borran todas las copias.
  let turno: Promise<unknown> = Promise.resolve()
  const escucha = Recibidos.addListener('recibido', () => {
    turno = turno.then(async () => {
      alEmpezar()
      const r = await tomar().catch((): Recibido => ({ archivos: [], fallas: ['No se pudo leer lo que llegó. Probá de nuevo.'] }))
      await Recibidos.soltar().catch(() => undefined)
      atender(r)
    })
  })
  return () => void escucha.then((e) => e.remove())
}

/** Un cuadro abierto puede tener algo a medio escribir: espera a que se cierre. */
export function cuandoNoHayCuadros(tarea: () => void): () => void {
  let reloj: ReturnType<typeof setTimeout> | undefined
  const mirar = () => {
    if (document.querySelector('dialog[open]')) reloj = setTimeout(mirar, 250)
    else tarea()
  }
  mirar()
  return () => clearTimeout(reloj)
}
