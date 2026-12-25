import 'fake-indexeddb/auto'
import { unzipSync } from 'fflate'
import { afterEach, expect, it, vi } from 'vitest'
import { guardarCopia, recuperarCopia } from './copia'
import * as datos from './datos'
import { guardarRegistro, leerRegistro } from './registro'

const guardado = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v) })
afterEach(() => guardado.clear())

const espera = () => new Promise((r) => setTimeout(r, 3))
const marca = (id: string, obraId: string): datos.Marca => ({ id, obraId, version: 'pdf', herramienta: 'texto', contenido: 'respirar', grosor: 0.1, tramos: [], creada: 1 })

async function copiar(): Promise<Uint8Array> {
  const trozos: Uint8Array[] = []
  await guardarCopia(async (t) => void trozos.push(t))
  return new Uint8Array(await new Blob(trozos as BlobPart[]).arrayBuffer())
}

it('guarda la biblioteca y la recupera sin pisar lo que cambió después', async () => {
  const pdf = new Uint8Array(200_000).map((_, i) => i % 251)
  const a = await datos.crearObra({ titulo: 'Ave: María?', autor: 'Schubert', version: 'pdf', contenido: pdf.buffer })
  const b = await datos.crearObra({ titulo: 'Ave  María', autor: '', version: 'digital', contenido: '<x>ñandú</x>' })
  await Promise.all([datos.guardarMarca(marca('m1', a.id)), datos.guardarMarca(marca('m2', a.id)), datos.guardarMarca(marca('m3', b.id))])
  await datos.borrarMarca(marca('m2', a.id))
  const lista = await datos.crearLista('Concierto', '2027-04-18')
  await datos.editarLista(lista.id, () => ({ obras: [b.id, a.id] }))
  const copia = await copiar()
  expect(Object.keys(unzipSync(copia)).sort()).toEqual(['Ave María (2)/original.pdf', 'Ave María/digital.musicxml', 'partitura.json'].sort())

  expect(await recuperarCopia(copia)).toEqual({ obras: 0, marcas: 0, listas: 0, total: 2 })

  await espera()
  await datos.eliminarObra(a.id)
  await datos.eliminarLista(lista.id)
  await datos.editarObra(b.id, { titulo: 'Nuevo título' })
  await datos.guardarCorreccion(b.id, '<x>corregida</x>')
  await datos.borrarMarca(marca('m3', b.id))
  await datos.guardarMarca(marca('m4', b.id))

  expect(await recuperarCopia(copia)).toEqual({ obras: 1, marcas: 1, listas: 1, total: 2 })
  expect(await datos.leerObra(a.id)).toMatchObject({ titulo: 'Ave: María?', autor: 'Schubert', pendiente: true })
  expect(new Uint8Array((await datos.leerArchivo(a.id, 'pdf')) as ArrayBuffer)).toEqual(pdf)
  expect(await datos.leerMarcas(a.id)).toMatchObject([{ id: 'm1', contenido: 'respirar' }])
  expect(await datos.leerObra(b.id)).toMatchObject({ titulo: 'Nuevo título' })
  expect(await datos.leerLista(lista.id)).toMatchObject({ lista: { nombre: 'Concierto', fecha: '2027-04-18', pendiente: true }, obras: [{ id: b.id }, { id: a.id }] })
  expect(await datos.leerArchivo(b.id, 'digital')).toBe('<x>corregida</x>')
  expect((await datos.leerMarcas(b.id)).map((m) => m.id)).toEqual(['m4'])
})

it('rechaza un archivo que no es una copia', async () => {
  await expect(recuperarCopia(new Uint8Array([1, 2, 3]))).rejects.toThrow(/no es una copia/)
})

it('lleva el registro de la voz, y no cambia el que ya está marcado', async () => {
  const tenor = { grave: 48, aguda: 67 }
  guardarRegistro(tenor)
  const copia = await copiar()
  guardado.clear()
  await recuperarCopia(copia)
  expect(leerRegistro()).toEqual(tenor)
  guardarRegistro({ grave: 41, aguda: 60 })
  await recuperarCopia(copia)
  expect(leerRegistro()).toEqual({ grave: 41, aguda: 60 })
})
