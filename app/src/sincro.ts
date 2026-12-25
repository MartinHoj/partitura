import { useSyncExternalStore } from 'react'
import * as datos from './datos'
import type { Archivo, MarcaGuardada, Obra, Version } from './datos'
import { pedirCredencial } from './ingreso'

/** La función de Neon. Con la dirección vacía, la app funciona igual pero sin copia en línea. */
const SERVIDOR: string = import.meta.env.VITE_SINCRO ?? 'https://br-purple-art-bo4ofwzp-sincro.compute.c-11.us-east-2.aws.neon.tech'
export const haySincro = SERVIDOR !== ''

const GUARDADO = 'sincro'
const POR_VEZ = 200

interface Cuenta {
  /** De quién es, para no mezclar dos bibliotecas. */
  cuenta: string
  /** Permiso propio de esta tablet. No es la clave de Google. */
  llave: string
  /** Hasta qué cambio se recibió. */
  desde: number
  ultima?: number
}

export interface EstadoSincro {
  activa: boolean
  ocupada: boolean
  ultima?: number
  /** Por qué no se pudo, para mostrar. */
  aviso?: string
  /** La llave ya no sirve. */
  vencida?: boolean
}

export class Rechazo extends Error {
  constructor(readonly estado: number, readonly motivo: string, mensaje: string) {
    super(mensaje)
  }
}

interface Registro { tipo: 'obra' | 'marca'; id: string; obra: string; cambiada: number; borrada: boolean; datos: Record<string, unknown> }

const leerCuenta = (): Cuenta | undefined => JSON.parse(localStorage.getItem(GUARDADO) ?? 'null') ?? undefined
const guardarCuenta = (c: Cuenta) => localStorage.setItem(GUARDADO, JSON.stringify(c))

let estado: EstadoSincro = { activa: haySincro && !!leerCuenta(), ocupada: false, ultima: leerCuenta()?.ultima }
const oyentes = new Set<() => void>()

function avisar(cambio: Partial<EstadoSincro>) {
  estado = { ...estado, ...cambio }
  oyentes.forEach((o) => o())
}

export const useSincro = () =>
  useSyncExternalStore((o) => {
    oyentes.add(o)
    return () => oyentes.delete(o)
  }, () => estado)

// ---------------------------------------------------------------- servidor

async function llamar(metodo: string, ruta: string, permiso: string, cuerpo?: BodyInit): Promise<Response> {
  const r = await fetch(SERVIDOR + ruta, { method: metodo, headers: { authorization: `Bearer ${permiso}` }, body: cuerpo })
  if (r.ok) return r
  const { motivo = '', error } = (await r.json().catch(() => ({}))) as { motivo?: string; error?: string }
  throw new Rechazo(r.status, motivo, error ?? 'La copia en línea no respondió bien. Probá más tarde.')
}

const pedir = async <T>(...p: Parameters<typeof llamar>) => (await llamar(...p)).json() as Promise<T>

/** Cambia la credencial de Google, que dura una hora, por una llave de esta tablet. */
export const pedirLlave = (credencial: string) => pedir<{ llave: string; cuenta: string }>('POST', '/entrar', credencial)

export async function activar(): Promise<void> {
  const { llave, cuenta } = await pedirLlave(await pedirCredencial())
  const anterior = leerCuenta()
  if (anterior && anterior.cuenta !== cuenta) throw new Error('Este dispositivo ya usa la copia en línea con otra cuenta. Para cambiarla, primero tocá “Dejar de usar”.')
  if (!anterior) await datos.marcarTodoPendiente()
  guardarCuenta({ desde: 0, ...anterior, cuenta, llave })
  avisar({ activa: true, aviso: undefined })
  await sincronizar()
}

/** Lo guardado queda en la tablet y en línea. */
export async function desactivar(): Promise<void> {
  const llave = leerCuenta()?.llave
  localStorage.removeItem(GUARDADO)
  avisar({ activa: false, ocupada: false, ultima: undefined, aviso: undefined })
  if (llave) await llamar('POST', '/salir', llave).catch(() => undefined) // Sin conexión, vence sola.
}

// ---------------------------------------------------------------- ida y vuelta

let enCurso: Promise<void> | undefined
let otraVez = false

/**
 * Trae lo que cambió en otros dispositivos y manda lo de este.
 * Con una obra abierta solo manda: cambiarla mientras se lee sería peor que esperar.
 */
export function sincronizar(): Promise<void> {
  if (!haySincro || !leerCuenta()) return Promise.resolve()
  if (enCurso) {
    otraVez = true
    return enCurso
  }
  enCurso = (async () => {
    avisar({ ocupada: true })
    try {
      let aviso: string | undefined
      do {
        otraVez = false
        if (!leerCuenta()) return
        aviso = await ronda()
      } while (otraVez)
      const cuenta = leerCuenta()
      if (!cuenta) return
      const ultima = Date.now()
      guardarCuenta({ ...cuenta, ultima })
      avisar({ ultima, aviso, vencida: false })
    } catch (e) {
      if (leerCuenta()) avisar({ aviso: explicar(e), vencida: e instanceof Rechazo && e.estado === 401 })
    } finally {
      enCurso = undefined
      avisar({ ocupada: false })
    }
  })()
  return enCurso
}

function explicar(e: unknown): string {
  if (e instanceof Rechazo && e.estado === 401) return 'Hay que ingresar de nuevo con Google.'
  if (e instanceof TypeError) return 'No hay conexión. Se manda cuando vuelva.'
  return e instanceof Error ? e.message : String(e)
}

const leyendo = () => !!(history.state as { obra?: string } | null)?.obra

async function ronda(): Promise<string | undefined> {
  const { llave } = leerCuenta()!
  const desde = () => leerCuenta()?.desde ?? 0
  const avanzar = (hasta: number) => {
    const cuenta = leerCuenta()
    if (cuenta) guardarCuenta({ ...cuenta, desde: hasta })
  }

  for (let mas = true; mas && !leyendo();) {
    const r = await pedir<{ registros: Registro[]; hasta: number; mas: boolean }>('GET', `/cambios?desde=${desde()}`, llave)
    for (const registro of r.registros) {
      if (leyendo()) return // Se abrió una obra: sigue al volver a la biblioteca.
      if (registro.tipo === 'obra') await recibirObra(registro, llave)
    }
    await datos.recibirMarcas(r.registros.filter((x) => x.tipo === 'marca').map(aMarca))
    avanzar(r.hasta)
    mas = r.mas
  }

  let aviso: string | undefined
  const { obras, marcas } = await datos.leerPendientes()
  const listas: Obra[] = []
  for (const o of obras) {
    try {
      for (const a of o.borrada ? [] : await datos.archivosPorSubir(o.id)) {
        await llamar('PUT', `/archivos/${o.id}/${a.version}?cambiado=${a.cambiado}`, llave, typeof a.contenido === 'string' ? new TextEncoder().encode(a.contenido) : a.contenido)
        await datos.marcarSubido(a)
      }
      listas.push(o)
    } catch (e) {
      // Un archivo que no entra no frena a los demás.
      if (!(e instanceof Rechazo && e.estado === 413)) throw e
      aviso = `“${o.titulo}” no se pudo guardar en línea. ${e.message}`
    }
  }
  const sinEnviar = new Set(obras.filter((o) => !listas.includes(o)).map((o) => o.id))
  const cambios = [
    ...listas.map((obra) => ({ obra, registro: deObra(obra) })),
    ...marcas.filter((m) => !sinEnviar.has(m.obraId)).map((marca) => ({ marca, registro: deMarca(marca) })),
  ]
  for (let i = 0; i < cambios.length; i += POR_VEZ) {
    const tanda = cambios.slice(i, i + POR_VEZ)
    const r = await pedir<{ aceptados: string[]; hasta: number }>('POST', '/cambios', llave, JSON.stringify({ desde: desde(), registros: tanda.map((c) => c.registro) }))
    const aceptados = new Set(r.aceptados)
    const si = tanda.filter((c) => aceptados.has(c.registro.id))
    await datos.confirmarEnvio(si.flatMap((c) => ('obra' in c ? [c.obra] : [])), si.flatMap((c) => ('marca' in c ? [c.marca] : [])))
    avanzar(r.hasta)
    if (si.length < tanda.length && !leyendo()) otraVez = true // Llegó algo de otro dispositivo en el medio.
  }
  return aviso
}

async function recibirObra(registro: Registro, llave: string): Promise<void> {
  const obra = aObra(registro)
  const nuevos: Archivo[] = []
  if (!obra.borrada) {
    const tengo = await datos.fechasDeArchivos(obra.id)
    for (const version of datos.versionesDe(obra)) {
      if ((tengo[version] ?? 0) >= obra.archivos[version]!) continue
      try {
        const r = await llamar('GET', `/archivos/${obra.id}/${version}`, llave)
        const cambiado = Number(r.headers.get('x-cambiado'))
        nuevos.push({ obraId: obra.id, version, cambiado, contenido: version === 'digital' ? await r.text() : await r.arrayBuffer() })
        obra.archivos[version] = cambiado
      } catch (e) {
        if (!(e instanceof Rechazo && e.estado === 404)) throw e
        delete obra.archivos[version]
      }
    }
    if (!datos.versionesDe(obra).length) return
  }
  await datos.recibirObra(obra, nuevos)
}

// ---------------------------------------------------------------- qué se manda

/** Por dónde iba y el tamaño quedan en cada dispositivo. */
export function deObra(o: Obra): Registro {
  const { titulo, autor, archivos, creada, salteadas, conMusica, revisados, lectura: { semitonos, partes, ocultos } } = o
  const contenido = o.borrada ? {} : { titulo, autor, archivos, creada, salteadas, conMusica, revisados, semitonos, partes, ocultos }
  return { tipo: 'obra', id: o.id, obra: o.id, cambiada: o.cambiada, borrada: !!o.borrada, datos: contenido }
}

export function aObra({ id, cambiada, borrada, datos: d }: Registro): Obra {
  const { titulo = '', autor = '', archivos = {}, creada = cambiada, salteadas, conMusica, revisados, semitonos = 0, partes, ocultos } =
    d as Partial<Obra> & Partial<Pick<Obra['lectura'], 'semitonos' | 'partes' | 'ocultos'>>
  const version: Version = archivos.digital && !archivos.pdf ? 'digital' : 'pdf'
  return {
    id, titulo, autor, archivos: { ...archivos }, creada, abierta: cambiada, cambiada, borrada: borrada || undefined, salteadas, conMusica, revisados,
    lectura: { version, paginaPdf: 1, zoomPdf: 1, compas: '', tamano: 45, semitonos, partes, ocultos },
  }
}

function deMarca({ id, obraId, cambiada, borrada, pendiente: _, ...resto }: MarcaGuardada): Registro {
  return { tipo: 'marca', id, obra: obraId, cambiada, borrada: !!borrada, datos: resto }
}

const aMarca = ({ id, obra, cambiada, borrada, datos: d }: Registro) => ({ ...d, id, obraId: obra, cambiada, borrada: borrada || undefined }) as MarcaGuardada

// ---------------------------------------------------------------- cuándo

/** Sincroniza sola al volver a la app, al dejarla y al recuperar la conexión. */
export function sincronizarSola(): () => void {
  const alCambiar = () => void sincronizar()
  document.addEventListener('visibilitychange', alCambiar)
  window.addEventListener('online', alCambiar)
  return () => {
    document.removeEventListener('visibilitychange', alCambiar)
    window.removeEventListener('online', alCambiar)
  }
}
