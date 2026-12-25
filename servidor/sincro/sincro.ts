import { createHash, randomBytes } from 'node:crypto'
import { Rechazo, type Persona } from '../lib/permiso.ts'
import type { Base } from './base.ts'

const DIAS = 90
const POR_VEZ = 500
export const MAX_REGISTROS = 200
const MAX_ARCHIVO = 30 * 1024 * 1024
/** El plan gratuito da 1 GB para todo. Al llegar acá se avisa, en vez de que fallen las escrituras. */
const MAX_CUENTA = 400 * 1024 * 1024

export interface Registro {
  tipo: 'obra' | 'marca' | 'lista'
  id: string
  /** La obra a la que pertenece. Una obra o una lista se nombra a sí misma. */
  obra: string
  cambiada: number
  borrada: boolean
  datos: object
}

const huella = (texto: string) => createHash('sha256').update(texto).digest('hex')
const listar = (autorizados: string | undefined) => (autorizados ?? '').toLowerCase().split(',').map((c) => c.trim()).filter(Boolean)

// ---------------------------------------------------------------- llaves

/** Da una llave propia, para no pedir la cuenta de Google cada hora. */
export async function entrar(b: Base, { cuenta, correo }: Persona): Promise<{ llave: string; cuenta: string }> {
  const llave = randomBytes(32).toString('base64url')
  await b.juntos(async (t) => {
    await t.consultar('insert into cuentas (id) values ($1) on conflict do nothing', [cuenta])
    await t.consultar('delete from llaves where vence < now()')
    await t.consultar(`insert into llaves values ($1, $2, $3, now() + interval '${DIAS} days')`, [huella(llave), cuenta, huella(correo)])
  })
  return { llave, cuenta }
}

/** De quién es una llave. Deja de servir apenas se saca el correo de la lista. */
export async function reconocer(b: Base, encabezado: string | null, autorizados: string | undefined): Promise<string> {
  const llave = /^Bearer (\S+)$/.exec(encabezado ?? '')?.[1]
  const [fila] = llave
    ? await b.consultar<{ cuenta: string; correo: string; pronto: boolean }>(
        `select cuenta, correo, vence < now() + interval '${DIAS / 2} days' as pronto from llaves where huella = $1 and vence > now()`, [huella(llave)])
    : []
  if (!fila || !listar(autorizados).some((c) => huella(c) === fila.correo)) throw new Rechazo(401, 'sin_ingreso', 'Ingresá con tu cuenta de Google.')
  if (fila.pronto) await b.consultar(`update llaves set vence = now() + interval '${DIAS} days' where huella = $1`, [huella(llave!)])
  return fila.cuenta
}

export async function salir(b: Base, encabezado: string | null): Promise<void> {
  await b.consultar('delete from llaves where huella = $1', [huella((encabezado ?? '').replace(/^Bearer /, ''))])
}

// ---------------------------------------------------------------- cambios

const CAMPOS = 'tipo, id, obra, cambiada::float8 as cambiada, borrada, datos'

export interface Novedades { registros: Registro[]; hasta: number; mas: boolean }

/** Lo que cambió después de lo último que vio esta tablet. */
export async function recibir(b: Base, cuenta: string, desde: number): Promise<Novedades> {
  const filas = await b.consultar<Registro & { orden: number }>(
    `select ${CAMPOS}, orden::float8 as orden from registros where cuenta = $1 and orden > $2 order by orden limit ${POR_VEZ + 1}`, [cuenta, desde])
  const registros = filas.slice(0, POR_VEZ)
  return { registros: registros.map(({ orden: _, ...r }) => r), hasta: registros.at(-1)?.orden ?? desde, mas: filas.length > POR_VEZ }
}

/**
 * Guarda los cambios de una tablet. Si alguno pisa algo que esa tablet todavía no vio, no lo acepta:
 * primero lo tiene que recibir y juntar. `hasta` avanza solo si no quedó nada ajeno sin ver.
 */
export async function enviar(b: Base, cuenta: string, desde: number, registros: Registro[]): Promise<{ aceptados: string[]; hasta: number }> {
  return b.juntos(async (t) => {
    // Bloquea la cuenta, así los cambios quedan numerados en el orden en que se ven.
    const [fila] = await t.consultar<{ orden: number }>('select orden::float8 as orden from cuentas where id = $1 for update', [cuenta])
    const antes = fila!.orden
    let orden = antes
    const aceptados: string[] = []
    for (const r of registros) {
      const [previo] = await t.consultar<{ orden: number }>('select orden::float8 as orden from registros where cuenta = $1 and tipo = $2 and id = $3', [cuenta, r.tipo, r.id])
      if (previo && previo.orden > desde) continue
      if (r.tipo === 'marca') {
        const [obra] = await t.consultar("select 1 from registros where cuenta = $1 and tipo = 'obra' and id = $2 and borrada", [cuenta, r.obra])
        if (obra) {
          aceptados.push(r.id) // La obra ya se eliminó: la marca no hace falta.
          continue
        }
      }
      await t.consultar(
        `insert into registros (cuenta, tipo, id, obra, cambiada, borrada, datos, orden) values ($1, $2, $3, $4, $5, $6, $7, $8)
         on conflict (cuenta, tipo, id) do update set cambiada = excluded.cambiada, borrada = excluded.borrada, datos = excluded.datos, orden = excluded.orden`,
        [cuenta, r.tipo, r.id, r.obra, r.cambiada, r.borrada, JSON.stringify(r.datos), ++orden])
      if (r.tipo === 'obra' && r.borrada) {
        await t.consultar("delete from registros where cuenta = $1 and tipo = 'marca' and obra = $2", [cuenta, r.id])
        await t.consultar('delete from archivos where cuenta = $1 and obra = $2', [cuenta, r.id])
      }
      aceptados.push(r.id)
    }
    await t.consultar('update cuentas set orden = $2 where id = $1', [cuenta, orden])
    return { aceptados, hasta: antes === desde ? orden : desde }
  })
}

const esTexto = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max
const esFecha = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0

export function comprobar(cuerpo: unknown): { desde: number; registros: Registro[] } {
  const { desde, registros } = (cuerpo ?? {}) as { desde?: unknown; registros?: unknown }
  const valido = (r: Partial<Registro> | null) =>
    !!r && (r.tipo === 'obra' || r.tipo === 'marca' || r.tipo === 'lista') && esTexto(r.id, 64) && esTexto(r.obra, 64) && (r.tipo === 'marca' || r.id === r.obra)
    && esFecha(r.cambiada) && typeof r.borrada === 'boolean' && typeof r.datos === 'object' && r.datos !== null && !Array.isArray(r.datos)
  if (!esFecha(desde) || !Array.isArray(registros) || registros.length > MAX_REGISTROS || !registros.every(valido)) {
    throw new Rechazo(422, 'no_valido', 'La app mandó datos que el servidor no entiende. Puede faltar actualizarla.')
  }
  return { desde, registros }
}

// ---------------------------------------------------------------- archivos

export interface Archivo { cambiado: number; contenido: Uint8Array }

export async function guardarArchivo(b: Base, cuenta: string, obra: string, version: string, { cambiado, contenido }: Archivo): Promise<void> {
  if (contenido.length > MAX_ARCHIVO) throw new Rechazo(413, 'muy_grande', 'El archivo pesa más de 30 MB.')
  const [otros] = await b.consultar<{ ocupado: number }>(
    'select coalesce(sum(octet_length(contenido)), 0)::float8 as ocupado from archivos where cuenta = $1 and not (obra = $2 and version = $3)', [cuenta, obra, version])
  if (otros!.ocupado + contenido.length > MAX_CUENTA) throw new Rechazo(413, 'lleno', 'La copia en línea está llena.')
  await b.consultar(
    `insert into archivos (cuenta, obra, version, cambiado, contenido) values ($1, $2, $3, $4, $5)
     on conflict (cuenta, obra, version) do update set cambiado = excluded.cambiado, contenido = excluded.contenido where archivos.cambiado <= excluded.cambiado`,
    [cuenta, obra, version, cambiado, contenido])
}

export async function leerArchivo(b: Base, cuenta: string, obra: string, version: string): Promise<Archivo> {
  const [fila] = await b.consultar<Archivo>(
    'select cambiado::float8 as cambiado, contenido from archivos where cuenta = $1 and obra = $2 and version = $3', [cuenta, obra, version])
  if (!fila) throw new Rechazo(404, 'no_esta', 'Ese archivo no está en la copia en línea.')
  return fila
}
