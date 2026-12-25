import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose'
import { beforeAll, expect, test } from 'vitest'
import { crearLocal } from './local.ts'

let autorizados = 'ana@ejemplo.com, luis@ejemplo.com'
let clave: CryptoKey
let claves: ReturnType<typeof createLocalJWKSet>
let servicio: Awaited<ReturnType<typeof crearLocal>>

beforeAll(async () => {
  const par = await generateKeyPair('RS256')
  clave = par.privateKey
  claves = createLocalJWKSet({ keys: [{ ...(await exportJWK(par.publicKey)), kid: 'k', alg: 'RS256' }] })
  servicio = await crearLocal(() => ({ cliente: 'app', autorizados }), claves)
})

const pedir = (metodo: string, ruta: string, llave?: string, body?: BodyInit) =>
  servicio.fetch(new Request(`https://x${ruta}`, { method: metodo, body, headers: llave ? { authorization: `Bearer ${llave}` } : {} }))

async function entrar(quien: string): Promise<string> {
  const credencial = await new SignJWT({ iss: 'accounts.google.com', aud: 'app', sub: `id-${quien}`, email: `${quien}@ejemplo.com`, email_verified: true })
    .setProtectedHeader({ alg: 'RS256', kid: 'k' }).setExpirationTime('1m').sign(clave)
  const r = await pedir('POST', '/entrar', credencial)
  if (r.status !== 200) throw new Error(String(r.status))
  return ((await r.json()) as { llave: string }).llave
}

const obra = (id: string, cambiada: number, mas = {}) => ({ tipo: 'obra', id, obra: id, cambiada, borrada: false, datos: { titulo: `${id} ${cambiada}` }, ...mas })
const marca = (id: string, de: string, cambiada: number) => ({ tipo: 'marca', id, obra: de, cambiada, borrada: false, datos: { grosor: 1 } })
const enviar = async (llave: string, desde: number, registros: object[]) => (await pedir('POST', '/cambios', llave, JSON.stringify({ desde, registros }))).json() as Promise<{ aceptados: string[]; hasta: number }>
const recibir = async (llave: string, desde: number) => (await pedir('GET', `/cambios?desde=${desde}`, llave)).json() as Promise<{ registros: { id: string; datos: object }[]; hasta: number; mas: boolean }>

test('sin llave válida no se entra a ninguna ruta', async () => {
  for (const [m, r] of [['GET', '/quien'], ['GET', '/cambios?desde=0'], ['POST', '/cambios'], ['PUT', '/archivos/a/pdf?cambiado=1'], ['GET', '/archivos/a/pdf']] as const) {
    expect((await pedir(m, r)).status).toBe(401)
    expect((await pedir(m, r, 'inventada')).status).toBe(401)
  }
  await expect(entrar('otra')).rejects.toThrow('403')
})

test('la llave deja de servir al salir o al sacar el correo de la lista', async () => {
  const llave = await entrar('luis')
  expect((await pedir('GET', '/quien', llave)).status).toBe(200)
  autorizados = 'ana@ejemplo.com'
  expect((await pedir('GET', '/quien', llave)).status).toBe(401)
  autorizados = 'ana@ejemplo.com, luis@ejemplo.com'
  await pedir('POST', '/salir', llave)
  expect((await pedir('GET', '/quien', llave)).status).toBe(401)
})

test('dos tablets de la misma cuenta se pasan los cambios sin pisarse', async () => {
  const [a, b] = [await entrar('ana'), await entrar('ana')]
  const uno = await enviar(a, 0, [obra('o1', 10), marca('m1', 'o1', 11)])
  expect(uno).toEqual({ aceptados: ['o1', 'm1'], hasta: 2 })

  // B todavía no vio nada: no puede pisar o1, pero sí sumar lo suyo.
  const dos = await enviar(b, 0, [obra('o1', 99), obra('o2', 5)])
  expect(dos).toEqual({ aceptados: ['o2'], hasta: 0 })
  const visto = await recibir(b, 0)
  expect(visto.registros.map((r) => r.id)).toEqual(['o1', 'm1', 'o2'])
  expect(visto).toMatchObject({ hasta: 3, mas: false })
  expect(await enviar(b, 3, [obra('o1', 99)])).toEqual({ aceptados: ['o1'], hasta: 4 })
  expect((await recibir(a, 2)).registros).toMatchObject([{ id: 'o2' }, { id: 'o1', cambiada: 99, datos: { titulo: 'o1 99' } }])

  // Otra cuenta no ve nada.
  expect(await recibir(await entrar('luis'), 0)).toEqual({ registros: [], hasta: 0, mas: false })
})

test('al eliminar una obra se van sus archivos y marcas, y no vuelven', async () => {
  const llave = await entrar('luis')
  await enviar(llave, 0, [obra('x', 1), marca('mx', 'x', 1), obra('y', 1), marca('my', 'y', 1)])
  await pedir('PUT', '/archivos/x/pdf?cambiado=1', llave, new Uint8Array([1]))
  const r = await enviar(llave, 4, [obra('x', 2, { borrada: true }), marca('tarde', 'x', 3)])
  expect(r).toEqual({ aceptados: ['x', 'tarde'], hasta: 5 })
  expect((await recibir(llave, 0)).registros.map((r) => r.id)).toEqual(['y', 'my', 'x'])
  expect((await pedir('GET', '/archivos/x/pdf', llave)).status).toBe(404)
})

test('las listas viajan como lo demás, y eliminar una obra no las toca', async () => {
  const llave = await entrar('luis')
  const { hasta } = await recibir(llave, 0)
  const lista = { tipo: 'lista', id: 'l1', obra: 'l1', cambiada: 1, borrada: false, datos: { nombre: 'Concierto', obras: ['z', 'y'] } }
  const uno = await enviar(llave, hasta, [obra('z', 1), lista])
  await enviar(llave, uno.hasta, [obra('z', 2, { borrada: true })])
  expect((await recibir(llave, hasta)).registros).toMatchObject([{ id: 'l1', tipo: 'lista', datos: { obras: ['z', 'y'] } }, { id: 'z', borrada: true }])
})

test('una base creada antes de las listas las acepta, sin perder lo guardado', async () => {
  const nuevo = servicio
  servicio = await crearLocal(() => ({ cliente: 'app', autorizados }), claves, `
    create table cuentas (id text primary key, orden bigint not null default 0);
    create table registros (
      cuenta text not null references cuentas on delete cascade, tipo text not null check (tipo in ('obra', 'marca')), id text not null, obra text not null,
      cambiada bigint not null, borrada boolean not null, datos jsonb not null, orden bigint not null, primary key (cuenta, tipo, id)
    );
    insert into cuentas values ('id-ana', 1);
    insert into registros values ('id-ana', 'obra', 'vieja', 'vieja', 1, false, '{}', 1);`)
  const llave = await entrar('ana')
  expect(await enviar(llave, 1, [{ tipo: 'lista', id: 'l1', obra: 'l1', cambiada: 1, borrada: false, datos: {} }])).toEqual({ aceptados: ['l1'], hasta: 2 })
  expect((await recibir(llave, 0)).registros.map((r) => r.id)).toEqual(['vieja', 'l1'])
  servicio = nuevo
})

test('guarda el archivo más nuevo y lo devuelve igual', async () => {
  const llave = await entrar('ana')
  const bytes = new Uint8Array(300_000).map((_, i) => i % 256)
  expect((await pedir('PUT', '/archivos/o1/pdf?cambiado=20', llave, bytes)).status).toBe(200)
  await pedir('PUT', '/archivos/o1/pdf?cambiado=10', llave, new Uint8Array([9]))
  const r = await pedir('GET', '/archivos/o1/pdf', llave)
  expect(r.headers.get('x-cambiado')).toBe('20')
  expect(new Uint8Array(await r.arrayBuffer())).toEqual(bytes)
  expect((await pedir('GET', '/archivos/o1/pdf', await entrar('luis'))).status).toBe(404)
})

test('rechaza lo que no entiende o pesa demasiado', async () => {
  const llave = await entrar('ana')
  for (const cuerpo of ['', 'x', '{}', JSON.stringify({ desde: 0, registros: [{ ...obra('a', 1), tipo: 'otro' }] }), JSON.stringify({ desde: 0, registros: [marca('a', '', 1)] })]) {
    expect((await pedir('POST', '/cambios', llave, cuerpo)).status).toBe(422)
  }
  expect((await pedir('GET', '/cambios?desde=-1', llave)).status).toBe(422)
  expect((await pedir('PUT', '/archivos/a/pdf?cambiado=1', llave, new Uint8Array(30 * 1024 * 1024 + 1))).status).toBe(413)
  expect((await pedir('PUT', '/archivos/a/otro?cambiado=1', llave, 'x')).status).toBe(404)
})

test('manda de a tandas', async () => {
  const llave = await entrar('ana')
  const { hasta } = await recibir(llave, 0)
  let desde = hasta
  for (let i = 0; i < 3; i++) desde = (await enviar(llave, desde, Array.from({ length: 200 }, (_, k) => marca(`t${i}-${k}`, 'o1', 1)))).hasta
  const primera = await recibir(llave, hasta)
  expect(primera).toMatchObject({ mas: true, hasta: hasta + 500 })
  expect(await recibir(llave, primera.hasta)).toMatchObject({ mas: false, hasta: desde })
})
