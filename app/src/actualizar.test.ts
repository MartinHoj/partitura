import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { expect, it } from 'vitest'
import * as datos from './datos'

it('al actualizar la app, la biblioteca de la versión anterior queda igual y acepta listas', async () => {
  const antes = await openDB('partitura', 3, {
    upgrade(db) {
      db.createObjectStore('obras', { keyPath: 'id' })
      db.createObjectStore('archivos', { keyPath: ['obraId', 'version'] })
      db.createObjectStore('marcas', { keyPath: 'id' }).createIndex('porObra', 'obraId')
      db.createObjectStore('paginas', { keyPath: ['obraId', 'pagina'] })
    },
  })
  const obra = { id: 'o', titulo: 'Una', autor: '', archivos: { digital: 5 }, creada: 5, abierta: 5, cambiada: 5, pendiente: false, lectura: { version: 'digital' } }
  await antes.add('obras', obra)
  await antes.add('archivos', { obraId: 'o', version: 'digital', contenido: '<x/>', cambiado: 5 })
  antes.close()

  expect(await datos.listarObras()).toEqual([obra])
  expect(await datos.leerArchivo('o', 'digital')).toBe('<x/>')
  const { id } = await datos.crearLista('Ensayo')
  await datos.editarLista(id, () => ({ obras: ['no llegó', 'o'] }))
  expect((await datos.leerLista(id))!.obras).toEqual(['no llegó', obra])
})
