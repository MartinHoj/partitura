// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { beforeEach, expect, it, vi } from 'vitest'
import * as datos from './datos'

vi.mock('./ingreso', () => ({ pedirCredencial: async () => 'credencial' }))
vi.stubEnv('VITE_SINCRO', 'https://sincro.ejemplo')
vi.stubEnv('VITE_CONVERSOR', 'https://respaldo.ejemplo')
const { convertir, detener, estadoDe } = await import('./conversion')

type Respuesta = [number, object] | Error
let pedidos: string[]
let paginas: Record<string, Respuesta[]>
let maquina: [number, object]
const musica = (n: string) => `<measure number="${n}"/>`
const esperarDeVerdad = globalThis.setTimeout

beforeEach(() => {
  vi.stubGlobal('setTimeout', (f: () => void) => esperarDeVerdad(f, 0)) // Las esperas entre intentos no demoran la prueba.
  pedidos = []
  paginas = {}
  maquina = [200, { nombre: 'conv', url: 'https://maquina.ejemplo', clave: 'k' }]
  vi.stubGlobal('fetch', async (url: string, { method, body, signal }: RequestInit) => {
    signal?.throwIfAborted()
    const { host, pathname, search } = new URL(url)
    pedidos.push(`${method} ${host === 'respaldo.ejemplo' ? host : ''}${pathname}${search}`)
    const dar = ([status, cuerpo]: [number, object]) => new Response(JSON.stringify(cuerpo), { status })
    if (method === 'DELETE') return dar([200, {}])
    if (pathname === '/api/maquina') return dar(maquina)
    if (pathname === '/entrar') return dar([200, { llave: 'l', cuenta: '1' }])
    if (pathname === '/pdf') return dar([200, {}])
    if (pathname === '/juntar') return dar([200, { musicxml: `<score-partwise>${(JSON.parse(String(body)) as { paginas: string[] }).paginas.join('')}</score-partwise>` }])
    const n = search.replace('?pagina=', '')
    const respuesta = paginas[n]?.shift() ?? [200, { musicxml: musica(n) }]
    if (respuesta instanceof Error) throw respuesta
    return dar(respuesta)
  })
})

const nueva = () => datos.crearObra({ titulo: 'Una', autor: '', version: 'pdf', contenido: new ArrayBuffer(3) })
const compases = async (id: string) => [...String(await datos.leerArchivo(id, 'digital')).matchAll(/number="(\d)"/g)].map((m) => m[1]).join('')

it('convierte, junta en orden, avisa qué páginas no se leyeron y borra la máquina', async () => {
  const { id } = await nueva()
  paginas = { 1: [[422, { motivo: 'sin_musica' }]], 3: [[422, { motivo: 'ilegible' }]] }
  await convertir(id, 4)
  expect(estadoDe(id)).toEqual({ paso: 'lista', salteadas: [3] })
  expect(await compases(id)).toBe('24')
  expect(await datos.leerObra(id)).toMatchObject({ archivos: { pdf: expect.any(Number), digital: expect.any(Number) }, salteadas: [3], lectura: { version: 'pdf' } })
  expect(await datos.leerPaginas(id)).toEqual([])
  expect(pedidos.at(-1)).toBe('DELETE /api/maquina?nombre=conv')
})

it('si se corta un momento, insiste; si no vuelve, sigue después desde donde quedó', async () => {
  const { id } = await nueva()
  const corte = () => new TypeError('Failed to fetch')
  paginas = { 1: [corte()], 2: Array.from({ length: 8 }, corte) }
  await convertir(id, 3)
  expect(estadoDe(id)).toMatchObject({ paso: 'falla', mensaje: expect.stringContaining('quedó guardado') })
  expect(pedidos).toContain('DELETE /api/maquina?nombre=conv')
  pedidos = []
  await convertir(id, 3)
  expect(pedidos.filter((p) => p.includes('convertir'))).toEqual(['POST /convertir?pagina=2', 'POST /convertir?pagina=3'])
  expect(await compases(id)).toBe('123')
})

it('un PDF sin música no deja una partitura vacía', async () => {
  const { id } = await nueva()
  paginas = { 1: [[422, { motivo: 'sin_musica' }]] }
  await convertir(id, 1)
  expect(estadoDe(id)).toEqual({ paso: 'falla', mensaje: 'No se encontró música en este PDF.' })
  expect(datos.versionesDe((await datos.leerObra(id))!)).toEqual(['pdf'])
  expect(await datos.leerPaginas(id)).toEqual([])
})

it('se puede detener, y las obras se convierten de a una', async () => {
  const [a, b] = [await nueva(), await nueva()]
  const tareas = [convertir(a.id, 1), convertir(b.id, 1)]
  expect(estadoDe(b.id)).toEqual({ paso: 'espera' })
  detener(b.id)
  await Promise.all(tareas)
  expect(estadoDe(a.id)).toMatchObject({ paso: 'lista' })
  expect(estadoDe(b.id)).toBeUndefined()
  expect(pedidos.filter((p) => p === 'POST /api/maquina')).toHaveLength(1)
})

it('sin cupo en Vercel, convierte en el de respaldo mandando el PDF con cada página', async () => {
  const { id } = await nueva()
  maquina = [503, { motivo: 'sin_cupo' }]
  await convertir(id, 2)
  expect(estadoDe(id)).toEqual({ paso: 'lista', salteadas: [] })
  expect(await compases(id)).toBe('12')
  expect(pedidos).toEqual(['POST /api/maquina', 'POST /entrar', 'POST respaldo.ejemplo/convertir?pagina=1', 'POST respaldo.ejemplo/convertir?pagina=2', 'POST respaldo.ejemplo/juntar'])
})

it('si la máquina de Vercel se cae a mitad de camino, el respaldo sigue con lo que falta', async () => {
  const { id } = await nueva()
  const caida = (): [number, object] => [500, {}]
  paginas = { 2: [caida(), caida(), caida(), caida()] }
  await convertir(id, 3)
  expect(estadoDe(id)).toMatchObject({ paso: 'lista' })
  expect(await compases(id)).toBe('123')
  expect(pedidos.filter((p) => p.includes('respaldo'))).toEqual(['POST respaldo.ejemplo/convertir?pagina=2', 'POST respaldo.ejemplo/convertir?pagina=3', 'POST respaldo.ejemplo/juntar'])
})

it('una cuenta sin permiso no prueba en el respaldo', async () => {
  const { id } = await nueva()
  maquina = [403, { motivo: 'no_autorizado', error: 'Esta cuenta no está autorizada.' }]
  await convertir(id, 1)
  expect(estadoDe(id)).toEqual({ paso: 'falla', mensaje: 'Esta cuenta no está autorizada.' })
  expect(pedidos).toEqual(['POST /api/maquina'])
})
