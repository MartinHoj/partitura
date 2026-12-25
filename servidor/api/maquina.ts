import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { borrar, crear, MAX_PAGINAS } from '../lib/maquina.ts'
import { Rechazo, verificar } from '../lib/permiso.ts'

// La app llega desde otro origen. No hay cookies: se entra con la credencial de Google.
const ENCABEZADOS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, DELETE',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-max-age': '86400',
  'cache-control': 'no-store',
}

async function responder(tarea: () => Promise<object>): Promise<Response> {
  try {
    return Response.json(await tarea(), { headers: ENCABEZADOS })
  } catch (e) {
    if (e instanceof Rechazo) return Response.json({ motivo: e.motivo, error: e.message }, { status: e.estado, headers: ENCABEZADOS })
    console.error(e)
    return Response.json({ motivo: 'falla', error: 'El servidor falló. Probá de nuevo.' }, { status: 500, headers: ENCABEZADOS })
  }
}

export const OPTIONS = () => new Response(null, { status: 204, headers: ENCABEZADOS })

/** Prepara una máquina temporal para convertir una obra. Recibe {"paginas": N}. */
export const POST = (pedido: Request) => responder(async () => {
  const { correo } = await verificar(pedido.headers.get('authorization'), {
    cliente: process.env.GOOGLE_CLIENTE,
    autorizados: process.env.CORREOS_AUTORIZADOS,
  })
  const { paginas } = await pedido.json().catch(() => ({})) as { paginas?: unknown }
  if (!Number.isInteger(paginas) || (paginas as number) < 1) throw new Rechazo(422, 'faltan_paginas', 'Falta la cantidad de páginas.')
  if ((paginas as number) > MAX_PAGINAS) throw new Rechazo(422, 'muchas_paginas', `Se pueden convertir hasta ${MAX_PAGINAS} páginas por obra.`)
  return crear(correo, paginas as number, await readFile(join(process.cwd(), 'conversor.tgz')))
})

/** Borra la máquina al terminar, para no gastar cupo. */
export const DELETE = (pedido: Request) => responder(async () => {
  await borrar(new URL(pedido.url).searchParams.get('nombre') ?? '')
  return {}
})
