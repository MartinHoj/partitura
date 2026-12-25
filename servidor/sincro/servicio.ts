import type { JWTVerifyGetKey } from 'jose'
import { Rechazo, verificar, type Ajustes } from '../lib/permiso.ts'
import type { Base } from './base.ts'
import * as sincro from './sincro.ts'

const MAX_CUERPO = 8 * 1024 * 1024
const MAX_ARCHIVO = 30 * 1024 * 1024
const ARCHIVO = /^\/archivos\/([\w-]{1,64})\/(pdf|digital)$/

// La app llega desde otro origen. No hay cookies: se entra con la llave.
const ENCABEZADOS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PUT',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-expose-headers': 'x-cambiado',
  'access-control-max-age': '86400',
  'cache-control': 'no-store',
}

async function leerCuerpo(pedido: Request, maximo: number): Promise<Uint8Array> {
  const partes: Uint8Array[] = []
  let largo = 0
  for await (const parte of pedido.body ?? []) {
    largo += parte.length
    if (largo > maximo) throw new Rechazo(413, 'muy_grande', `El archivo pesa más de ${maximo / 1024 / 1024} MB.`)
    partes.push(parte)
  }
  return Buffer.concat(partes)
}

function numero(url: URL, nombre: string): number {
  const valor = url.searchParams.get(nombre) ?? ''
  if (!/^\d{1,15}$/.test(valor)) throw new Rechazo(422, 'no_valido', 'Pedido incompleto.')
  return Number(valor)
}

/** Las rutas de la sincronización. `base` prepara la conexión la primera vez que se usa. */
export function crearServicio(base: () => Promise<Base>, ajustes: () => Ajustes, claves?: JWTVerifyGetKey) {
  async function atender(pedido: Request): Promise<Response> {
    const url = new URL(pedido.url)
    const ruta = `${pedido.method} ${url.pathname}`
    const permiso = pedido.headers.get('authorization')
    if (ruta === 'POST /entrar') {
      const persona = await verificar(permiso, ajustes(), claves)
      return Response.json(await sincro.entrar(await base(), persona), { headers: ENCABEZADOS })
    }
    if (!permiso) throw new Rechazo(401, 'sin_ingreso', 'Ingresá con tu cuenta de Google.')
    const b = await base()
    if (ruta === 'POST /salir') {
      await sincro.salir(b, permiso)
      return Response.json({}, { headers: ENCABEZADOS })
    }
    const cuenta = await sincro.reconocer(b, permiso, ajustes().autorizados)
    if (ruta === 'GET /quien') return Response.json({}, { headers: ENCABEZADOS })
    if (ruta === 'GET /cambios') return Response.json(await sincro.recibir(b, cuenta, numero(url, 'desde')), { headers: ENCABEZADOS })
    if (ruta === 'POST /cambios') {
      const cuerpo = await leerCuerpo(pedido, MAX_CUERPO)
      let leido: unknown
      try {
        leido = JSON.parse(new TextDecoder().decode(cuerpo))
      } catch { /* `comprobar` lo rechaza. */ }
      const { desde, registros } = sincro.comprobar(leido)
      return Response.json(await sincro.enviar(b, cuenta, desde, registros), { headers: ENCABEZADOS })
    }
    const [, obra, version] = ARCHIVO.exec(url.pathname) ?? []
    if (obra && version && pedido.method === 'PUT') {
      const cambiado = numero(url, 'cambiado')
      await sincro.guardarArchivo(b, cuenta, obra, version, { cambiado, contenido: await leerCuerpo(pedido, MAX_ARCHIVO) })
      return Response.json({}, { headers: ENCABEZADOS })
    }
    if (obra && version && pedido.method === 'GET') {
      const { cambiado, contenido } = await sincro.leerArchivo(b, cuenta, obra, version)
      return new Response(contenido as Uint8Array<ArrayBuffer>, { headers: { ...ENCABEZADOS, 'content-type': 'application/octet-stream', 'x-cambiado': String(cambiado) } })
    }
    throw new Rechazo(404, 'no_existe', 'No existe.')
  }

  return {
    async fetch(pedido: Request): Promise<Response> {
      if (pedido.method === 'OPTIONS') return new Response(null, { status: 204, headers: ENCABEZADOS })
      try {
        return await atender(pedido)
      } catch (e) {
        if (e instanceof Rechazo) return Response.json({ motivo: e.motivo, error: e.message }, { status: e.estado, headers: ENCABEZADOS })
        console.error(e)
        return Response.json({ motivo: 'falla', error: 'El servidor falló. Probá de nuevo.' }, { status: 500, headers: ENCABEZADOS })
      }
    },
  }
}
