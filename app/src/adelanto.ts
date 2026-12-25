import * as datos from './datos'
import type { Contenido, Obra, Version } from './datos'
import { identificar } from './importar'
import { medirLamina } from './lamina'
import * as motor from './motor'
import { adelantarPdf } from './pdf'
import type { Medidas } from './useMedidas'
import { vistaDe } from './vista'

/**
 * En una lista, prepara la primera página de la obra que sigue mientras se lee la actual: en un concierto no puede haber espera.
 * Si al abrirla algo cambió, por ejemplo se giró la tablet, se abre como cualquier otra.
 */
let adelanto: { clave: string; obra?: Obra; contenido?: Contenido; soltar?: () => void } | undefined

export async function adelantar(id: string, medidas: Medidas): Promise<void> {
  const clave = `${id} ${medidas.ancho} ${medidas.alto}`
  if (adelanto?.clave === clave) return
  adelanto?.soltar?.()
  const este: NonNullable<typeof adelanto> = adelanto = { clave }
  const obra = await datos.leerObra(id)
  if (!obra || adelanto !== este) return
  const { version } = obra.lectura
  const [contenido, marcas] = await Promise.all([datos.leerArchivo(id, version), datos.leerMarcas(id)])
  if (adelanto !== este) return
  Object.assign(este, { obra, contenido })
  if (typeof contenido === 'string') motor.adelantar(identificar(contenido), vistaDe(medidas, obra.lectura))
  else {
    const suyas = marcas.filter((m) => m.version === 'pdf')
    este.soltar = adelantarPdf(contenido, async (pdf) => (await medirLamina(pdf, 1, medidas, obra.lectura, suyas)).ancho)
  }
}

/** El archivo de una obra. Si se adelantó, es el mismo que ya está preparado. */
export async function leerContenido(obra: Obra, version: Version): Promise<Contenido> {
  const a = adelanto
  if (a?.contenido && a.obra!.id === obra.id && a.obra!.lectura.version === version && a.obra!.archivos[version] === obra.archivos[version]) return a.contenido
  return datos.leerArchivo(obra.id, version)
}

/** Al dejar la lista, libera la memoria. */
export function soltarAdelanto() {
  adelanto?.soltar?.()
  adelanto = undefined
  motor.soltarAdelanto()
}
