// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { beforeEach, expect, it, vi } from 'vitest'
import { agregar as agregarTodo, type Eleccion, type Preguntas } from './agregar'
import { armarCompartida } from './compartida'
import { recuperarCopia } from './copia'
import * as datos from './datos'

vi.mock('./motor', () => ({ abrir: async () => ({ paginas: 1, pagina: 1, ms: 0 }) }))
vi.mock('./pdf', () => ({ abrirPdf: async () => ({ cerrar: () => undefined }) }))

const pdf = (nombre: string, dentro = nombre) => new File([`%PDF-1.4 ${dentro}`], nombre, { type: 'application/pdf' })
const cancion = (nota: string) => `<score-partwise><part-list/><part id="P1"><measure number="1"><note><pitch><step>${nota}</step><octave>4</octave></pitch></note></measure></part></score-partwise>`
const elegir = (e: Eleccion) => vi.fn(async (_igual: datos.Obra, _unica: boolean) => e)
const nunca = () => vi.fn(async (): Promise<Eleccion> => { throw new Error('no tenía que preguntar') })

/** Para lo que no manda otra persona. */
const agregar = async (archivos: File[], repetida: Preguntas['repetida']) => {
  const { abrir, errores } = await agregarTodo(archivos, { repetida, recibida: async () => { throw new Error('no la mandó nadie') } })
  return { abrir: abrir && 'obra' in abrir ? abrir.obra : undefined, errores }
}

beforeEach(async () => {
  for (const l of await datos.listarListas()) await datos.eliminarLista(l.id)
  for (const o of await datos.listarObras()) await datos.eliminarObra(o.id)
})

it('agrega un archivo y dice cuál abrir', async () => {
  const { abrir, errores } = await agregar([pdf('Ave María.pdf')], nunca())
  expect(errores).toEqual([])
  expect(await datos.leerObra(abrir!)).toMatchObject({ titulo: 'Ave María', archivos: { pdf: expect.any(Number) } })
})

it('con una ficha, el título y el autor salen de ahí y no del archivo', async () => {
  const deUnCiclo = cancion('C').replace('<part-list/>', '<work><work-title>Winterreise</work-title></work><identification><creator type="composer">F. Schubert</creator></identification><part-list/>')
  const { abrir } = await agregarTodo([new File([deUnCiclo], 'x.musicxml')], { repetida: nunca(), recibida: nunca() as never }, { titulo: 'Gute Nacht', autor: 'Franz Schubert' })
  expect(await datos.leerObra((abrir as { obra: string }).obra)).toMatchObject({ titulo: 'Gute Nacht', autor: 'Franz Schubert' })
})

it('si el mismo archivo ya está, pregunta y abre la que tenía', async () => {
  const { abrir } = await agregar([pdf('Ave María.pdf')], nunca())
  await datos.editarObra(abrir!, { titulo: 'Con otro título' })
  const preguntar = elegir('la que tengo')
  expect(await agregar([pdf('Copia (1).pdf', 'Ave María.pdf')], preguntar)).toEqual({ abrir, errores: [] })
  expect(preguntar).toHaveBeenCalledWith(expect.objectContaining({ titulo: 'Con otro título' }), true)
  expect(await datos.listarObras()).toHaveLength(1)
})

it('puede agregarla otra vez, o no hacer nada', async () => {
  const primera = await agregar([pdf('A.pdf')], nunca())
  expect(await agregar([pdf('A.pdf')], elegir('nada'))).toEqual({ abrir: undefined, errores: [] })
  expect(await datos.listarObras()).toHaveLength(1)
  const segunda = await agregar([pdf('A.pdf')], elegir('otra'))
  expect(segunda.abrir).not.toBe(primera.abrir)
  expect(await datos.listarObras()).toHaveLength(2)
})

it('con varios archivos sigue con los que se pueden leer, y pregunta solo por el repetido', async () => {
  await agregar([pdf('A.pdf')], nunca())
  const preguntar = elegir('la que tengo')
  const r = await agregar([pdf('A.pdf'), new File(['hola'], 'nota.txt'), pdf('B.pdf')], preguntar)
  expect(r).toEqual({ abrir: undefined, errores: ['nota.txt: No es un PDF ni una partitura MusicXML.'] })
  expect(preguntar).toHaveBeenCalledTimes(1)
  expect(preguntar.mock.calls[0]![1]).toBe(false)
  expect((await datos.listarObras()).map((o) => o.titulo).sort()).toEqual(['A', 'B'])
})

it('reconoce una partitura digital aunque se haya corregido', async () => {
  const { abrir } = await agregar([new File([cancion('C')], 'c.musicxml')], nunca())
  await datos.guardarCorreccion(abrir!, cancion('D'))
  expect(await agregar([new File([cancion('C')], 'otra.xml')], elegir('la que tengo'))).toEqual({ abrir, errores: [] })
})

it('reconoce el PDF que se le sumó a una obra, y no confunde las versiones', async () => {
  const { abrir } = await agregar([new File([cancion('C')], 'c.musicxml')], nunca())
  await datos.agregarVersion(abrir!, 'pdf', await pdf('x.pdf').arrayBuffer())
  expect((await agregar([pdf('x.pdf')], elegir('la que tengo'))).abrir).toBe(abrir)
})

it('una obra eliminada no cuenta como repetida', async () => {
  const { abrir } = await agregar([pdf('A.pdf')], nunca())
  await datos.eliminarObra(abrir!)
  expect((await agregar([pdf('A.pdf')], nunca())).abrir).toBeDefined()
})

it('reconoce una obra de antes, que no tenía huella, sin contarlo como un cambio', async () => {
  const { abrir } = await agregar([pdf('A.pdf')], nunca())
  const { huellas, ...antes } = (await datos.leerObra(abrir!))!
  expect(huellas).toBeDefined()
  await datos.recibirObra({ ...antes, cambiada: antes.cambiada + 5 }, [])
  await quitarHuella(abrir!)
  await datos.confirmarEnvio([(await datos.leerObra(abrir!))!], [], [])
  const guardada = (await datos.leerObra(abrir!))!
  expect((await agregar([pdf('A.pdf')], elegir('la que tengo'))).abrir).toBe(abrir)
  expect(await datos.leerObra(abrir!)).toMatchObject({ huellas, cambiada: guardada.cambiada, pendiente: false })
})

/** Deja la obra como la guardaba la versión anterior de la app. */
async function quitarHuella(id: string) {
  const db = await new Promise<IDBDatabase>((si) => { const r = indexedDB.open('partitura'); r.onsuccess = () => si(r.result) })
  await new Promise((si) => {
    const t = db.transaction('obras', 'readwrite')
    const r = t.objectStore('obras').get(id)
    r.onsuccess = () => { delete r.result.huellas; t.objectStore('obras').put(r.result) }
    t.oncomplete = si
  })
  db.close()
}

async function compartir(obras: string[], conMarcas = false, lista?: datos.Lista): Promise<File> {
  const trozos: Uint8Array<ArrayBuffer>[] = []
  await armarCompartida({ obras, lista, conMarcas, leer: datos.leerPaquete, escribir: async (t) => { trozos.push(t.slice()) } })
  return new File(trozos, 'documento.bin') // WhatsApp puede cambiarle el nombre.
}
const aceptar = (a = { conMarcas: true, reemplazar: false }) => ({ repetida: nunca(), recibida: vi.fn(async () => a) })

it('una obra que mandó otra persona se muestra antes, y se abre al aceptar', async () => {
  const { abrir } = await agregar([pdf('Ave María.pdf')], nunca())
  await datos.editarObra(abrir!, { autor: 'Schubert' })
  const archivo = await compartir([abrir!])
  await datos.eliminarObra(abrir!)
  const no = { repetida: nunca(), recibida: vi.fn(async () => undefined) }
  expect(await agregarTodo([archivo], no)).toEqual({ abrir: undefined, errores: [] })
  expect(await datos.listarObras()).toHaveLength(0)
  const si = aceptar()
  const r = await agregarTodo([archivo], si)
  expect(si.recibida).toHaveBeenCalledWith(expect.objectContaining({ obras: [expect.objectContaining({ titulo: 'Ave María' })] }), [expect.objectContaining({ versiones: ['pdf'] })])
  expect(r.errores).toEqual([])
  expect(await datos.leerObra((r.abrir as { obra: string }).obra)).toMatchObject({ titulo: 'Ave María', autor: 'Schubert' })
})

it('recibir lo mismo dos veces no duplica ni cambia nada', async () => {
  const { abrir } = await agregar([pdf('A.pdf')], nunca())
  await datos.guardarLectura(abrir!, { ...(await datos.leerObra(abrir!))!.lectura, semitonos: -3 })
  const archivo = await compartir([abrir!], true)
  const antes = await datos.leerObra(abrir!)
  expect(await agregarTodo([archivo], aceptar())).toEqual({ abrir: { obra: abrir }, errores: [] })
  expect(await datos.leerObra(abrir!)).toEqual(antes)
  expect(await datos.listarObras()).toHaveLength(1)
})

it('una lista llega con sus obras, y abre la lista', async () => {
  const a = await agregar([pdf('A.pdf')], nunca())
  const b = await agregar([pdf('B.pdf')], nunca())
  const { id } = await datos.crearLista('Concierto')
  await datos.editarLista(id, () => ({ obras: [b.abrir!, a.abrir!], fecha: '2027-03-01' }))
  const archivo = await compartir([b.abrir!, a.abrir!], false, (await datos.leerLista(id))!.lista)
  await datos.eliminarLista(id)
  await datos.eliminarObra(a.abrir!)
  // La que queda acá es la misma música, agregada por su cuenta.
  await datos.eliminarObra(b.abrir!)
  const propia = await agregar([pdf('Mi B.pdf', 'B.pdf')], nunca())
  const r = await agregarTodo([archivo], aceptar())
  expect(r).toEqual({ abrir: { lista: id }, errores: [] })
  const { lista, obras } = (await datos.leerLista(id))!
  expect(lista).toMatchObject({ nombre: 'Concierto', fecha: '2027-03-01' })
  expect(obras.map((o) => (typeof o === 'string' ? o : o.titulo))).toEqual(['Mi B', 'A'])
  expect(lista.obras[0]).toBe(propia.abrir)
})

it('cada archivo va por su lado: las copias no se agregan y lo compartido no se recupera', async () => {
  const { abrir } = await agregar([pdf('A.pdf')], nunca())
  const archivo = await compartir([abrir!])
  await expect(recuperarCopia(new Uint8Array(await archivo.arrayBuffer()))).rejects.toThrow('botón Agregar')
  const { guardarCopia } = await import('./copia')
  const trozos: Uint8Array<ArrayBuffer>[] = []
  await guardarCopia(async (t) => { trozos.push(t.slice()) })
  expect((await agregarTodo([new File(trozos, 'c.zip')], aceptar())).errores).toEqual(['c.zip: Es una copia de toda la biblioteca. Abrila desde Copias.'])
})

it('un archivo compartido cortado no toca la biblioteca', async () => {
  const { abrir } = await agregar([pdf('A.pdf')], nunca())
  const entero = new Uint8Array(await (await compartir([abrir!])).arrayBuffer())
  await datos.eliminarObra(abrir!)
  const { errores } = await agregarTodo([new File([entero.slice(0, entero.length * 0.6)], 'A.partitura')], aceptar())
  expect(errores).toEqual(['A.partitura: El archivo está dañado o incompleto. Pedí que te lo manden de nuevo.'])
  expect(await datos.listarObras()).toHaveLength(0)
})

it('una partitura digital vacía o rota no entra, aunque el archivo esté entero', async () => {
  const { abrir } = await agregar([new File([cancion('C')], 'c.musicxml')], nunca())
  const archivo = async (contenido: string) => {
    const trozos: Uint8Array<ArrayBuffer>[] = []
    const leer = async (id: string) => { const p = await datos.leerPaquete(id); return { ...p, obra: { ...p.obra, id: 'otra' }, archivos: p.archivos.map((a) => ({ ...a, contenido })) } }
    await armarCompartida({ obras: [abrir!], conMarcas: false, leer, escribir: async (t) => { trozos.push(t.slice()) } })
    return new File(trozos, 'c.partitura')
  }
  expect((await agregarTodo([await archivo('<score-partwise>nada</score-partwise>')], aceptar())).errores).toEqual(['c.partitura: No se pudo abrir “c”. La partitura está vacía.'])
  expect((await agregarTodo([await archivo('<score-partwise>')], aceptar())).errores).toEqual(['c.partitura: No se pudo abrir “c”. El archivo está dañado.'])
  expect(await datos.listarObras()).toHaveLength(1)
})
