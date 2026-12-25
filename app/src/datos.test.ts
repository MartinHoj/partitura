import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import * as datos from './datos'

const nueva = (titulo: string) => datos.crearObra({ titulo, autor: '', version: 'pdf', contenido: new Uint8Array([1, 2, 3]).buffer })
const marca = (id: string, obraId: string, creada: number): datos.Marca =>
  ({ id, obraId, version: 'pdf', herramienta: 'lapiz', grosor: 0.1, tramos: [], creada })

it('guarda una obra con su archivo y le suma la partitura digital', async () => {
  const { id } = await nueva('Una')
  await datos.agregarVersion(id, 'digital', '<score-partwise/>')
  expect(await datos.leerObra(id)).toMatchObject({ archivos: { pdf: expect.any(Number), digital: expect.any(Number) }, lectura: { version: 'digital' } })
  expect(new Uint8Array((await datos.leerArchivo(id, 'pdf')) as ArrayBuffer)).toEqual(new Uint8Array([1, 2, 3]))
  expect(await datos.leerArchivo(id, 'digital')).toBe('<score-partwise/>')
})

it('no reemplaza una versión que ya existe', async () => {
  const { id } = await nueva('Dos')
  await expect(datos.agregarVersion(id, 'pdf', new ArrayBuffer(1))).rejects.toThrow(/ya tiene/)
  expect(((await datos.leerArchivo(id, 'pdf')) as ArrayBuffer).byteLength).toBe(3)
})

it('al eliminar una obra borra sus archivos y marcas, y no toca las de otra', async () => {
  const [a, b] = [await nueva('A'), await nueva('B')]
  await Promise.all([datos.guardarMarca(marca('m1', a.id, 1)), datos.guardarMarca(marca('m2', b.id, 1))])
  await datos.eliminarObra(a.id)
  expect(await datos.leerObra(a.id)).toBeUndefined()
  await expect(datos.leerArchivo(a.id, 'pdf')).rejects.toThrow()
  expect(await datos.leerMarcas(a.id)).toEqual([])
  expect(await datos.leerMarcas(b.id)).toHaveLength(1)
  expect(await datos.leerArchivo(b.id, 'pdf')).toBeDefined()
})

it('guardar la lectura no revive una obra eliminada', async () => {
  const obra = await nueva('Fugaz')
  await datos.eliminarObra(obra.id)
  await datos.guardarLectura(obra.id, obra.lectura)
  expect(await datos.leerObra(obra.id)).toBeUndefined()
})

it('devuelve las marcas en el orden en que se hicieron', async () => {
  const { id } = await nueva('Orden')
  for (const [m, t] of [['z', 1], ['a', 2]] as const) await datos.guardarMarca(marca(m, id, t))
  expect((await datos.leerMarcas(id)).map((m) => m.id)).toEqual(['z', 'a'])
})

const estado = (cambiada: number, archivos: datos.Obra['archivos'], mas: Partial<datos.Obra> = {}): datos.Obra => ({
  id: 'x', titulo: `t${cambiada}`, autor: '', archivos, creada: 1, abierta: cambiada, cambiada,
  lectura: { version: 'pdf', paginaPdf: cambiada, zoomPdf: 1, compas: '', tamano: 45, semitonos: cambiada }, ...mas,
})

it('al juntar dos estados gana el último cambio y queda el archivo más nuevo', () => {
  const mia = estado(10, { pdf: 1 })
  const conDigital = estado(9, { pdf: 1, digital: 9 }, { salteadas: [2] })
  expect(datos.juntarObras(mia, conDigital)).toMatchObject({ titulo: 't10', cambiada: 10, pendiente: true, archivos: { pdf: 1, digital: 9 }, salteadas: [2] })
  expect(datos.juntarObras(conDigital, mia)).toMatchObject({ titulo: 't10', cambiada: 11, pendiente: true, archivos: { pdf: 1, digital: 9 }, salteadas: [2], lectura: { paginaPdf: 9, semitonos: 10 } })
  const otra = datos.juntarObras(mia, estado(12, { pdf: 1 }))
  expect(otra).toMatchObject({ titulo: 't12', cambiada: 12, lectura: { paginaPdf: 10, semitonos: 12 } })
  expect(otra.pendiente).toBeUndefined()
})
