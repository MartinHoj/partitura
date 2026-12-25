// Sincronización en esta computadora: node scripts/local.ts. Los datos se pierden al cerrarlo.
import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import { crearLocal } from '../sincro/local.ts'

const PUERTO = Number(process.env.PUERTO ?? 8787)
const servicio = await crearLocal(() => ({ cliente: process.env.GOOGLE_CLIENTE, autorizados: process.env.CORREOS_AUTORIZADOS }))

createServer(async (pedido, respuesta) => {
  const conCuerpo = !['GET', 'HEAD', 'OPTIONS'].includes(pedido.method!)
  const r = await servicio.fetch(new Request(`http://localhost:${PUERTO}${pedido.url}`, {
    method: pedido.method,
    headers: pedido.headers as Record<string, string>,
    ...(conCuerpo ? { body: Readable.toWeb(pedido) as ReadableStream, duplex: 'half' } : {}),
  } as RequestInit))
  console.log(pedido.method, pedido.url, r.status)
  respuesta.writeHead(r.status, Object.fromEntries(r.headers))
  respuesta.end(Buffer.from(await r.arrayBuffer()))
}).listen(PUERTO, () => console.log(`http://localhost:${PUERTO}`))
