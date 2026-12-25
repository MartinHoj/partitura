import 'fake-indexeddb/auto'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { beforeEach, expect, it, vi } from 'vitest'
import { armarCompartida, comparar, leerCompartida, marcasQueSirven, traeAlgo, type Cambio, type Compartida } from './compartida'
import * as datos from './datos'
import type { Marca, Obra, Version } from './datos'

const PDF = new TextEncoder().encode('%PDF-1.7 de prueba').buffer as ArrayBuffer
const espera = () => new Promise((r) => setTimeout(r, 3))
const marca = (obraId: string, contenido: string, version: Version = 'pdf'): Marca => ({
  id: crypto.randomUUID(), obraId, version, herramienta: 'texto', contenido, grosor: 0.1, tramos: [{ compas: 'c1', pentagrama: 0, puntos: [{ x: 0.5, y: 0.5 }] }], creada: 1,
})

/** La obra de quien la manda, con ajustes suyos. */
async function delDirector(): Promise<Obra> {
  const o = await datos.crearObra({ titulo: 'Ave María', autor: 'Schubert', version: 'pdf', contenido: PDF })
  await datos.guardarConversion(o.id, '<digital 1/>', [3], [1, 2])
  await datos.guardarLectura(o.id, { ...o.lectura, semitonos: -4, partes: { P2: { semitonos: 0, oculta: true } }, ocultos: [[5, 8]], miParte: { id: 'P1', octavaAbajo: true }, nota: 62, sonido: { pulso: 90 } })
  await datos.guardarMarca(marca(o.id, 'respirar'))
  await datos.guardarMarca(marca(o.id, 'más piano', 'digital'))
  return (await datos.leerObra(o.id))!
}

async function armar(obras: string[], conMarcas = true, lista?: datos.Lista): Promise<Uint8Array> {
  const trozos: Uint8Array[] = []
  await armarCompartida({ obras, lista, conMarcas, leer: datos.leerPaquete, escribir: async (t) => void trozos.push(t) })
  return new Uint8Array(await new Blob(trozos as BlobPart[]).arrayBuffer())
}

const comparada = async (c: Compartida, i = 0): Promise<Cambio> => {
  const llega = c.obras[i]!
  const digital = llega.archivos.find((a) => a.version === 'digital')
  return comparar(llega, digital && (await datos.huellaDe(digital.contenido)), await datos.leerMia(llega))
}
async function recibir(archivo: Uint8Array, reemplazar = false): Promise<{ id: string; cambio: Cambio }> {
  const cambio = await comparada(leerCompartida(archivo)!)
  return { cambio, id: await datos.sumarCompartida(cambio, marcasQueSirven(cambio, reemplazar), reemplazar) }
}
const textos = async (id: string) => (await datos.leerMarcas(id)).map((m) => m.contenido).sort()

/** Los dos dispositivos comparten la base de prueba: se vacía para hacer de otra persona. */
beforeEach(async () => {
  for (const o of await datos.listarObras()) await olvidar(o.id)
})
async function olvidar(id: string) {
  await datos.eliminarObra(id)
  await new Promise<void>((listo) => {
    const r = indexedDB.open('partitura')
    r.onsuccess = () => {
      const t = r.result.transaction('obras', 'readwrite')
      t.objectStore('obras').delete(id)
      t.oncomplete = () => { r.result.close(); listo() }
    }
  })
}

it('manda la obra sin nada de quien la manda', async () => {
  const mia = await delDirector()
  const adentro = unzipSync(await armar([mia.id]))
  expect(Object.keys(adentro).sort()).toEqual(['Ave María/digital.musicxml', 'Ave María/original.pdf', 'partitura.json'])
  const indice = JSON.parse(strFromU8(adentro['partitura.json']!))
  expect(Object.keys(indice).sort()).toEqual(['formato', 'obras', 'tipo'])
  expect(Object.keys(indice.obras[0]).sort()).toEqual(['archivos', 'autor', 'conMusica', 'id', 'marcas', 'salteadas', 'titulo'])
  expect(Object.keys(indice.obras[0].marcas[0]).sort()).toEqual(['cambiada', 'contenido', 'creada', 'grosor', 'herramienta', 'id', 'tramos', 'version'])
  expect(JSON.stringify(indice)).not.toMatch(/semitonos|miParte|ocultos|pulso|lectura|abierta|pendiente|grabac/)
  expect(leerCompartida(await armar([mia.id], false))!.obras[0]!.marcas).toEqual([])
})

it('quien la recibe la tiene igual, en su tono, y recibirla de nuevo no cambia nada', async () => {
  const suya = await delDirector()
  const archivo = await armar([suya.id])
  await olvidar(suya.id)

  const { id, cambio } = await recibir(archivo)
  expect(cambio.mia).toBeUndefined()
  const mia = (await datos.leerObra(id))!
  expect(mia).toMatchObject({ titulo: 'Ave María', autor: 'Schubert', salteadas: [3], conMusica: [1, 2], pendiente: true, lectura: { semitonos: 0, version: 'digital' } })
  expect(mia.lectura.miParte ?? mia.lectura.partes ?? mia.lectura.ocultos).toBeUndefined()
  expect(new Uint8Array((await datos.leerArchivo(id, 'pdf')) as ArrayBuffer)).toEqual(new Uint8Array(PDF))
  expect(await textos(id)).toEqual(['más piano', 'respirar'])

  await datos.guardarLectura(id, { ...mia.lectura, semitonos: 3 })
  await datos.guardarMarca(marca(id, 'mía'))
  const otra = await comparada(leerCompartida(archivo)!)
  expect(traeAlgo(otra)).toBe(false)
  await recibir(archivo)
  expect(await datos.listarObras()).toHaveLength(1)
  expect((await datos.leerObra(id))!.lectura.semitonos).toBe(3)
  expect(await textos(id)).toEqual(['más piano', 'mía', 'respirar'])
})

it('la reconoce si ya tenía el mismo PDF, y le suma lo que falta sin tocar el título', async () => {
  const suya = await delDirector()
  const archivo = await armar([suya.id])
  await olvidar(suya.id)
  const mia = await datos.crearObra({ titulo: 'Ave (coro)', autor: '', version: 'pdf', contenido: PDF })
  const { id, cambio } = await recibir(archivo)
  expect(id).toBe(mia.id)
  expect(cambio).toMatchObject({ versiones: ['digital'], dudosa: false })
  expect(await datos.leerObra(id)).toMatchObject({ titulo: 'Ave (coro)', lectura: { version: 'pdf' }, conMusica: [1, 2] })
  expect(await textos(id)).toEqual(['más piano', 'respirar'])
  expect(traeAlgo(await comparada(leerCompartida(archivo)!))).toBe(false)
})

it('una anotación recibida que se borra o se cambia acá queda como está acá', async () => {
  const suya = await delDirector()
  const [a, b] = await datos.leerMarcas(suya.id)
  const primero = await armar([suya.id])
  await espera()
  await datos.guardarMarca({ ...a!, contenido: 'del director, corregida' })
  await datos.guardarMarca({ ...b!, contenido: 'del director, corregida' })
  await datos.guardarMarca(marca(suya.id, 'nueva del director'))
  const segundo = await armar([suya.id])
  await olvidar(suya.id)

  const { id } = await recibir(primero)
  await datos.borrarMarca((await datos.leerMarcas(id)).find((m) => m.id === a!.id)!)
  await recibir(segundo)
  expect(await textos(id)).toEqual(['del director, corregida', 'nueva del director'])

  await datos.guardarMarca({ ...(await datos.leerMarcas(id)).find((m) => m.id === b!.id)!, contenido: 'cambiada por mí' })
  await recibir(segundo)
  expect(await textos(id)).toEqual(['cambiada por mí', 'nueva del director'])
})

it('lo que borra quien la manda no se borra acá', async () => {
  const suya = await delDirector()
  const primero = await armar([suya.id])
  await datos.borrarMarca((await datos.leerMarcas(suya.id))[0]!)
  const segundo = await armar([suya.id])
  await olvidar(suya.id)
  const { id } = await recibir(primero)
  await recibir(segundo)
  expect(await textos(id)).toEqual(['más piano', 'respirar'])
})

it('una digital más nueva reemplaza a la recibida, y si acá se corrigió, pregunta', async () => {
  const suya = await delDirector()
  const uno = await armar([suya.id])
  await espera()
  await datos.guardarCorreccion(suya.id, '<digital 2/>')
  const dos = await armar([suya.id])
  await espera()
  await datos.guardarCorreccion(suya.id, '<digital 3/>')
  const tres = await armar([suya.id])
  await olvidar(suya.id)

  const { id } = await recibir(uno)
  expect((await recibir(dos)).cambio).toMatchObject({ versiones: ['digital'], dudosa: false })
  expect(await datos.leerArchivo(id, 'digital')).toBe('<digital 2/>')
  expect(traeAlgo(await comparada(leerCompartida(uno)!))).toBe(false) // Una vieja no vuelve atrás.

  await espera()
  await datos.guardarCorreccion(id, '<mi corrección/>')
  expect(traeAlgo(await comparada(leerCompartida(dos)!))).toBe(false) // La corregí a partir de esa.
  expect((await recibir(tres, false)).cambio.dudosa).toBe(true)
  expect(await datos.leerArchivo(id, 'digital')).toBe('<mi corrección/>')
  const antes = (await datos.leerObra(id))!.archivos.digital!
  await recibir(tres, true)
  expect(await datos.leerArchivo(id, 'digital')).toBe('<digital 3/>')
  expect((await datos.leerObra(id))!.archivos.digital).toBeGreaterThan(antes)
  expect(traeAlgo(await comparada(leerCompartida(tres)!))).toBe(false)
})

it('si la convertí por mi cuenta, pregunta, y al dejar la mía no trae marcas de la otra', async () => {
  const suya = await delDirector()
  const archivo = await armar([suya.id])
  await olvidar(suya.id)
  const mia = await datos.crearObra({ titulo: 'Ave', autor: '', version: 'pdf', contenido: PDF })
  await datos.guardarConversion(mia.id, '<mi conversión/>', [], [1])
  expect((await recibir(archivo, false)).cambio.dudosa).toBe(true)
  expect(await textos(mia.id)).toEqual(['respirar'])
  expect(await datos.leerArchivo(mia.id, 'digital')).toBe('<mi conversión/>')
  await recibir(archivo, true)
  expect(await textos(mia.id)).toEqual(['más piano', 'respirar'])
})

it('una obra que se eliminó acá vuelve entera', async () => {
  const suya = await delDirector()
  const archivo = await armar([suya.id])
  await datos.eliminarObra(suya.id)
  await espera()
  const { id } = await recibir(archivo)
  expect(await datos.leerObra(id)).toMatchObject({ titulo: 'Ave María', pendiente: true })
  expect(await textos(id)).toEqual(['más piano', 'respirar'])
})

it('manda una lista con sus obras y respeta la que ya se cambió acá', async () => {
  const [a, b] = [await delDirector(), await datos.crearObra({ titulo: 'Kyrie', autor: '', version: 'digital', contenido: '<kyrie/>' })]
  const l = await datos.crearLista('Concierto', '2027-04-18')
  await datos.editarLista(l.id, () => ({ obras: [b.id, a.id] }))
  const lista = (await datos.leerLista(l.id))!.lista
  const llega = leerCompartida(await armar(lista.obras, false, lista))!
  expect(llega.obras.map((o) => o.titulo)).toEqual(['Kyrie', 'Ave María'])
  expect(llega.lista).toEqual({ id: l.id, nombre: 'Concierto', fecha: '2027-04-18', obras: [b.id, a.id], cambiada: lista.cambiada })

  await datos.eliminarLista(l.id)
  await datos.sumarLista(llega.lista!, [b.id, a.id])
  expect((await datos.leerLista(l.id))!.lista).toMatchObject({ nombre: 'Concierto', obras: [b.id, a.id], pendiente: true })
  await datos.editarLista(l.id, () => ({ nombre: 'Mi concierto', obras: [a.id] }))
  await datos.sumarLista({ ...llega.lista!, cambiada: Date.now() + 5 }, [b.id, a.id])
  expect((await datos.leerLista(l.id))!.lista).toMatchObject({ nombre: 'Mi concierto', obras: [a.id, b.id] })
})

it('un archivo dañado, ajeno o más nuevo da un aviso claro', async () => {
  const suya = await delDirector()
  const adentro = unzipSync(await armar([suya.id]))
  const indice = JSON.parse(strFromU8(adentro['partitura.json']!))
  const con = (cambio: (i: typeof indice) => void, archivos = adentro) => {
    const i = structuredClone(indice)
    cambio(i)
    return () => leerCompartida(zipSync({ ...archivos, 'partitura.json': strToU8(JSON.stringify(i)) }))
  }
  expect(con(() => undefined)()).toBeDefined()
  expect(leerCompartida(new Uint8Array([1, 2, 3]))).toBeUndefined()
  expect(leerCompartida(zipSync({ 'otra.txt': strToU8('hola') }))).toBeUndefined()
  expect(con((i) => { delete i.tipo })).toThrow(/desde Copias/)
  expect(con((i) => { i.formato = 2 })).toThrow(/más nueva/)
  const { 'Ave María/original.pdf': _, ...sinPdf } = adentro
  expect(con(() => undefined, sinPdf as typeof adentro)).toThrow(/dañado/)
  for (const romper of [
    (i: typeof indice) => { i.obras = [] },
    (i: typeof indice) => { i.obras.push(i.obras[0]) },
    (i: typeof indice) => { i.obras[0].id = '../otra' },
    (i: typeof indice) => { i.obras[0].titulo = { toString: 1 } },
    (i: typeof indice) => { i.obras[0].marcas[0].grosor = 'NaN' },
    (i: typeof indice) => { i.obras[0].marcas[0].tramos[0].puntos[0].x = null },
    (i: typeof indice) => { i.obras[0].marcas[0].herramienta = 'simbolo'; i.obras[0].marcas[0].contenido = 'toString' },
    (i: typeof indice) => { i.obras[0].archivos[0].version = 'exe' },
  ]) expect(con(romper)).toThrow(/dañado/)
})

it('una fecha del futuro no le gana a lo que se cambie acá', async () => {
  const suya = await delDirector()
  vi.useFakeTimers({ now: Date.now() + 1e10, toFake: ['Date'] })
  await datos.guardarMarca(marca(suya.id, 'con el reloj adelantado'))
  const archivo = await armar([suya.id])
  vi.useRealTimers()
  for (const m of leerCompartida(archivo)!.obras[0]!.marcas) expect(m.cambiada).toBeLessThanOrEqual(Date.now())
})
