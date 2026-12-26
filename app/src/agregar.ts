import { comparar, leerCompartida, marcasQueSirven, traeAlgo, type Cambio, type Compartida } from './compartida'
import { detener } from './conversion'
import * as datos from './datos'
import type { Contenido, Obra } from './datos'
import { explicar } from './errores'
import { agrupar, esFoto, fotosAPdf, tituloDeFotos } from './fotos'
import { interpretar, leerCabecera, type Importado } from './importar'
import { abrir } from './motor'
import type { Aceptada } from './ObraRecibida'
import { abrirPdf } from './pdf'

async function leer(archivos: File[]): Promise<Importado> {
  const [archivo] = archivos as [File]
  if (await esFoto(archivo)) return { titulo: tituloDeFotos(archivo.name), autor: '', version: 'pdf', contenido: await fotosAPdf(archivos) }
  return interpretar(archivo.name, new Uint8Array(await archivo.arrayBuffer()))
}

/** Lo abre como para leerlo: si no se puede mostrar, falla. */
async function comprobar(contenido: Contenido) {
  if (typeof contenido === 'string') {
    leerCabecera(contenido, '')
    await abrir(contenido, { ancho: 800, alto: 1200, tamano: 45, semitonos: 0 }, '')
  } else (await abrirPdf(contenido)).cerrar()
}

/** Lee un archivo, o varias fotos de una misma obra, y comprueba que se pueda mostrar antes de guardarlo. */
export async function importar(archivos: File[]): Promise<Importado> {
  const leido = await leer(archivos)
  await comprobar(leido.contenido)
  return leido
}

/** Qué hacer con un archivo que ya está en una obra. */
export type Eleccion = 'la que tengo' | 'otra' | 'nada'

export interface Preguntas {
  repetida: (igual: Obra, unica: boolean) => Promise<Eleccion>
  /** Llegó algo que mandó otra persona. Sin respuesta: no se agrega. */
  recibida: (compartida: Compartida, cambios: Cambio[]) => Promise<Aceptada | undefined>
}

export interface Agregado {
  /** Lo que conviene abrir, si se agregó una sola cosa. */
  abrir?: { obra: string } | { lista: string }
  errores: string[]
}

/** Agrega lo que mandó otra persona. Lo comprueba entero antes de tocar la biblioteca. */
async function recibir(compartida: Compartida, preguntar: Preguntas['recibida']): Promise<Agregado['abrir']> {
  const cambios: Cambio[] = []
  for (const obra of compartida.obras) {
    for (const { contenido } of obra.archivos) {
      await comprobar(contenido).catch((e: unknown) => {
        throw new Error(`No se pudo abrir “${obra.titulo}”. ${explicar(e)}`)
      })
    }
    const digital = obra.archivos.find((a) => a.version === 'digital')
    cambios.push(comparar(obra, digital && (await datos.huellaDe(digital.contenido)), await datos.leerMia(obra)))
  }
  const aceptada = await preguntar(compartida, cambios)
  if (!aceptada) return undefined
  const ids = new Map<string, string>()
  for (const c of cambios) {
    const marcas = aceptada.conMarcas ? marcasQueSirven(c, aceptada.reemplazar) : []
    // Si se estaba convirtiendo, la que llega ya está hecha.
    if (c.mia && c.versiones.includes('digital')) detener(c.mia.id)
    ids.set(c.llega.id, traeAlgo(c) ? await datos.sumarCompartida(c, marcas, aceptada.reemplazar) : c.mia!.id)
  }
  const { lista } = compartida
  if (!lista) return { obra: ids.get(compartida.obras[0]!.id)! }
  await datos.sumarLista(lista, [...new Set(lista.obras.map((o) => ids.get(o)!))])
  return { lista: lista.id }
}

/** Agrega archivos a la biblioteca. Si hay algo que decidir, pregunta. Con una ficha, el título y el autor salen de ahí y no del archivo. */
export async function agregar(archivos: File[], preguntar: Preguntas, ficha?: Pick<Obra, 'titulo' | 'autor'>): Promise<Agregado> {
  const grupos = await agrupar(archivos)
  const unica = grupos.length === 1
  const errores: string[] = []
  let abrir: Agregado['abrir']
  for (const grupo of grupos) {
    try {
      const compartida = await leerSiEsCompartida(grupo[0]!)
      if (compartida) {
        abrir = await recibir(compartida, preguntar.recibida)
        continue
      }
      const leido = await importar(grupo)
      const igual = await datos.buscarIgual(leido.version, leido.contenido)
      const eleccion = igual ? await preguntar.repetida(igual, unica) : 'otra'
      if (eleccion === 'otra') abrir = { obra: (await datos.crearObra({ ...leido, ...ficha })).id }
      else if (eleccion === 'la que tengo') abrir = { obra: igual!.id }
    } catch (e) {
      errores.push(`${grupo[0]!.name || 'Un archivo'}: ${explicar(e)}`)
    }
  }
  return { abrir: unica ? abrir : undefined, errores }
}

/** Mira solo el comienzo: un PDF grande no se lee dos veces. */
async function leerSiEsCompartida(archivo: File): Promise<Compartida | undefined> {
  const [p, k] = new Uint8Array(await archivo.slice(0, 2).arrayBuffer())
  return p === 0x50 && k === 0x4b ? leerCompartida(new Uint8Array(await archivo.arrayBuffer())) : undefined
}
