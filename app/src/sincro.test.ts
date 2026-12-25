import { IDBFactory } from 'fake-indexeddb'
import 'fake-indexeddb/auto'
import { beforeAll, expect, it, vi } from 'vitest'

// Prueba la app contra el servidor de verdad, con un Postgres en memoria y dos dispositivos.
const SERVIDOR = new URL('../../servidor/', import.meta.url).pathname
const URL_LOCAL = 'https://sincro.local'

let credencial: string
let deOtraCuenta: string
let sinConexion = false
let pedidos: string[] = []

beforeAll(async () => {
  const jose = await import(/* @vite-ignore */ `${SERVIDOR}node_modules/jose/dist/webapi/index.js`)
  const { crearLocal } = await import(/* @vite-ignore */ `${SERVIDOR}sincro/local.ts`)
  const par = await jose.generateKeyPair('RS256')
  const claves = jose.createLocalJWKSet({ keys: [{ ...(await jose.exportJWK(par.publicKey)), kid: 'k', alg: 'RS256' }] })
  const firmar = (sub: string): Promise<string> => new jose.SignJWT({ iss: 'accounts.google.com', aud: 'app', sub, email: 'ana@ejemplo.com', email_verified: true })
    .setProtectedHeader({ alg: 'RS256', kid: 'k' }).setExpirationTime('1h').sign(par.privateKey)
  credencial = await firmar('1')
  deOtraCuenta = await firmar('2')
  const servicio = await crearLocal(() => ({ cliente: 'app', autorizados: 'ana@ejemplo.com' }), claves)
  vi.stubGlobal('fetch', async (url: string, opciones?: RequestInit) => {
    if (sinConexion) throw new TypeError('Failed to fetch')
    pedidos.push(`${opciones?.method} ${url.replace(URL_LOCAL, '')}`)
    return servicio.fetch(new Request(url, opciones))
  })
  vi.stubGlobal('history', { state: null })
  vi.stubEnv('VITE_SINCRO', URL_LOCAL)
})

/** Una instalación de la app con su propia base y sus ajustes. */
async function crearDispositivo() {
  const base = new IDBFactory()
  const ajustes = new Map<string, string>()
  vi.resetModules()
  vi.doMock('./ingreso', () => ({ pedirCredencial: async () => credencial }))
  const usar = () => {
    vi.stubGlobal('indexedDB', base)
    vi.stubGlobal('localStorage', { getItem: (k: string) => ajustes.get(k) ?? null, setItem: (k: string, v: string) => ajustes.set(k, v), removeItem: (k: string) => ajustes.delete(k) })
  }
  usar()
  const datos = await import('./datos')
  const sincro = await import('./sincro')
  await datos.listarObras() // Abre su base antes de que se cambie por la otra.
  return { datos, ajustes, en: async <T>(tarea: (s: typeof sincro) => Promise<T>) => { usar(); return tarea(sincro) } }
}

const obra = (titulo: string) => ({ titulo, autor: '', version: 'digital' as const, contenido: `<x>${titulo}</x>` })
const pausa = () => new Promise((r) => setTimeout(r, 3))
const texto = async (d: { leerArchivo: (id: string, v: 'pdf' | 'digital') => Promise<unknown> }, id: string) => d.leerArchivo(id, 'digital')
const marca = (id: string, obraId: string) => ({ id, obraId, version: 'pdf' as const, herramienta: 'texto' as const, contenido: id, grosor: 0.1, tramos: [], creada: 1 })

it('dos dispositivos terminan con lo mismo', async () => {
  const a = await crearDispositivo()
  const b = await crearDispositivo()
  const pdf = new Uint8Array(50_000).map((_, i) => i % 253)

  const uno = await a.datos.crearObra({ titulo: 'Ave María', autor: 'Schubert', version: 'pdf', contenido: pdf.buffer })
  await a.datos.guardarMarca(marca('m1', uno.id))
  await a.en((s) => s.activar())
  const dos = await b.datos.crearObra({ titulo: 'De la otra', autor: '', version: 'digital', contenido: '<x>1</x>' })
  await b.en((s) => s.activar())
  await a.en((s) => s.sincronizar())

  for (const d of [a, b]) {
    expect((await d.datos.listarObras()).map((o) => o.titulo).sort()).toEqual(['Ave María', 'De la otra'])
    expect(new Uint8Array((await d.datos.leerArchivo(uno.id, 'pdf')) as ArrayBuffer)).toEqual(pdf)
    expect(await d.datos.leerMarcas(uno.id)).toMatchObject([{ id: 'm1', contenido: 'm1' }])
    expect(await texto(d.datos, dos.id)).toBe('<x>1</x>')
    expect(await d.datos.leerPendientes()).toEqual({ obras: [], marcas: [], listas: [] })
    // Reconoce el archivo aunque se haya agregado en el otro.
    expect(await d.datos.buscarIgual('pdf', pdf.buffer)).toMatchObject({ id: uno.id })
  }

  // Sin cambios no se manda nada.
  pedidos = []
  await b.en((s) => s.sincronizar())
  await b.en((s) => s.sincronizar())
  expect(pedidos.filter((p) => !p.startsWith('GET /cambios'))).toEqual([])

  // A corrige las notas; B, sin conexión, cambia el título, borra una marca y pone otra.
  await pausa()
  await a.datos.guardarCorreccion(dos.id, '<x>corregida</x>')
  await a.en((s) => s.sincronizar())
  await pausa()
  sinConexion = true
  await b.datos.editarObra(dos.id, { titulo: 'Otro título' })
  await b.datos.borrarMarca(marca('m1', uno.id))
  await b.datos.guardarMarca(marca('m2', uno.id))
  await b.en((s) => s.sincronizar())
  expect((await b.datos.leerPendientes()).marcas).toHaveLength(2)
  sinConexion = false
  await b.en((s) => s.sincronizar())
  await a.en((s) => s.sincronizar())
  for (const d of [a, b]) {
    expect(await d.datos.leerObra(dos.id)).toMatchObject({ titulo: 'Otro título' })
    expect(await texto(d.datos, dos.id)).toBe('<x>corregida</x>')
    expect((await d.datos.leerMarcas(uno.id)).map((m) => m.id)).toEqual(['m2'])
    expect(await d.datos.leerPendientes()).toEqual({ obras: [], marcas: [], listas: [] })
  }

  // Lo que se elimina en uno desaparece del otro.
  await a.datos.eliminarObra(uno.id)
  await a.en((s) => s.sincronizar())
  await b.en((s) => s.sincronizar())
  expect((await b.datos.listarObras()).map((o) => o.id)).toEqual([dos.id])
  await expect(b.datos.leerArchivo(uno.id, 'pdf')).rejects.toThrow()

  // Y si después se recupera de una copia, vuelve a los dos.
  await pausa()
  await b.datos.recuperar({ obra: { ...uno }, archivos: [{ obraId: uno.id, version: 'pdf', contenido: pdf.buffer, cambiado: uno.creada }], marcas: [{ ...marca('m9', uno.id), cambiada: 1 }] })
  await b.en((s) => s.sincronizar())
  await a.en((s) => s.sincronizar())
  expect(new Uint8Array((await a.datos.leerArchivo(uno.id, 'pdf')) as ArrayBuffer)).toEqual(pdf)
  expect((await a.datos.leerMarcas(uno.id)).map((m) => m.id)).toEqual(['m9'])
})

it('una lista llega al otro dispositivo en el mismo orden, y gana el último cambio', async () => {
  const [a, b] = [await crearDispositivo(), await crearDispositivo()]
  const [uno, dos, tres] = [await a.datos.crearObra(obra('Una')), await a.datos.crearObra(obra('Dos')), await a.datos.crearObra(obra('Tres'))]
  const { id } = await a.datos.crearLista('Concierto', '2027-04-18')
  await a.datos.editarLista(id, () => ({ obras: [tres.id, uno.id, dos.id] }))
  await a.en((s) => s.activar())
  await b.en((s) => s.activar())
  const enB = (await b.datos.leerLista(id))!
  expect(enB.lista).toMatchObject({ nombre: 'Concierto', fecha: '2027-04-18' })
  expect(enB.obras.map((o) => (o as { titulo: string }).titulo)).toEqual(['Tres', 'Una', 'Dos'])
  expect((await a.datos.leerPendientes()).listas).toEqual([])

  await a.datos.editarLista(id, () => ({ nombre: 'De A' }))
  await pausa()
  await b.datos.editarLista(id, ({ obras }) => ({ obras: obras.toReversed() }))
  for (const d of [b, a, b]) await d.en((s) => s.sincronizar())
  for (const d of [a, b]) expect((await d.datos.leerLista(id))!.lista).toMatchObject({ nombre: 'Concierto', obras: [dos.id, uno.id, tres.id] })

  // Una obra eliminada deja de verse, y una lista eliminada se va de los dos.
  await a.datos.eliminarObra(uno.id)
  for (const d of [a, b]) await d.en((s) => s.sincronizar())
  expect((await b.datos.leerLista(id))!.obras).toMatchObject([{ id: dos.id }, { id: tres.id }])
  await pausa()
  await b.datos.eliminarLista(id)
  for (const d of [b, a]) await d.en((s) => s.sincronizar())
  expect(await a.datos.leerLista(id)).toBeUndefined()
  expect((await a.datos.listarObras()).map((o) => o.id)).toEqual(expect.arrayContaining([dos.id, tres.id]))
})

it('si el servidor no entiende las listas, lo demás se guarda igual', async () => {
  const a = await crearDispositivo()
  await a.en((s) => s.activar())
  const { id } = await a.datos.crearObra(obra('Con lista'))
  await a.datos.crearLista('Ensayo')
  const nuevo = fetch
  vi.stubGlobal('fetch', async (url: string, o?: RequestInit) => (String(o?.body).includes('"lista"') ? Response.json({ motivo: 'no_valido', error: 'No entiende.' }, { status: 422 }) : nuevo(url, o)))
  await a.en((s) => s.sincronizar())
  expect(await a.datos.leerPendientes()).toMatchObject({ obras: [], listas: [{ nombre: 'Ensayo' }] })
  vi.stubGlobal('fetch', nuevo)
  await a.en((s) => s.sincronizar())
  expect((await a.datos.leerPendientes()).listas).toEqual([])
  expect(await a.datos.leerObra(id)).toMatchObject({ pendiente: false })
})

it('al actualizar la app llegan las listas que la versión anterior pasó de largo', async () => {
  const [a, b] = [await crearDispositivo(), await crearDispositivo()]
  await b.en((s) => s.activar())
  const { id } = await a.datos.crearLista('De antes')
  await a.en((s) => s.activar())
  // La versión anterior avanzaba igual, y no guardaba que las recibió.
  const cuenta = JSON.parse(a.ajustes.get('sincro')!)
  b.ajustes.set('sincro', JSON.stringify({ ...JSON.parse(b.ajustes.get('sincro')!), desde: cuenta.desde, conListas: undefined }))
  await b.en((s) => s.sincronizar())
  expect((await b.datos.leerLista(id))?.lista.nombre).toBe('De antes')
  pedidos = []
  await b.en((s) => s.sincronizar())
  expect(pedidos).toEqual([`GET /cambios?desde=${cuenta.desde}`])
})

it('con una obra abierta manda lo suyo y no recibe', async () => {
  const [a, b] = [await crearDispositivo(), await crearDispositivo()]
  await a.en((s) => s.activar())
  await b.en((s) => s.activar())
  await b.datos.crearObra({ titulo: 'Nueva en B', autor: '', version: 'digital', contenido: '<x/>' })
  await b.en((s) => s.sincronizar())
  const mia = await a.datos.crearObra({ titulo: 'Abierta en A', autor: '', version: 'digital', contenido: '<y/>' })
  vi.stubGlobal('history', { state: { obra: mia.id } })
  await a.en((s) => s.sincronizar())
  expect((await a.datos.listarObras()).some((o) => o.titulo === 'Nueva en B')).toBe(false)
  expect((await a.datos.leerPendientes()).obras).toEqual([])
  vi.stubGlobal('history', { state: null })
  await a.en((s) => s.sincronizar())
  expect((await a.datos.listarObras()).some((o) => o.titulo === 'Nueva en B')).toBe(true)
})

it('no mezcla dos cuentas, y al dejar de usarla no borra nada', async () => {
  const a = await crearDispositivo()
  const { id } = await a.datos.crearObra({ titulo: 'Mía', autor: '', version: 'digital', contenido: '<x/>' })
  await a.en((s) => s.activar())
  const antes = credencial
  credencial = deOtraCuenta
  await expect(a.en((s) => s.activar())).rejects.toThrow('otra cuenta')
  await a.en((s) => s.desactivar())
  pedidos = []
  await a.en((s) => s.sincronizar())
  expect(pedidos).toEqual([])
  expect(await texto(a.datos, id)).toBe('<x/>')
  credencial = antes
})
