// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { crearSalida } from './salida'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Safari/604.1'
let bajados: string[]

beforeEach(() => {
  bajados = []
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }))
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { bajados.push(this.download) })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const navegador = (datos: object) => vi.stubGlobal('navigator', { userAgent: '', maxTouchPoints: 0, pdfViewerEnabled: true, ...datos })

async function mandar(opciones = {}) {
  const salida = await crearSalida('Obra.pdf', 'application/pdf', opciones)
  await salida.escribir(new Uint8Array([1, 2]))
  await salida.escribir(new Uint8Array([3]))
  return salida.terminar()
}

it('en una computadora descarga el archivo', async () => {
  navegador({ canShare: () => true, share: vi.fn() })
  expect(await mandar()).toEqual({ lugar: 'Descargas › Obra.pdf' })
  expect(bajados).toEqual(['Obra.pdf'])
})

it('en un iPhone lo manda por el panel de compartir, y cerrarlo no es un error', async () => {
  const share = vi.fn(async (_: { files: File[] }) => { throw new DOMException('', 'AbortError') })
  navegador({ userAgent: IPHONE, canShare: () => true, share })
  const { lugar, compartir } = await mandar()
  await compartir!()
  expect(lugar).toBeUndefined()
  expect([share.mock.calls[0]![0].files[0]!.name, share.mock.calls[0]![0].files[0]!.size]).toEqual(['Obra.pdf', 3])
  expect(bajados).toEqual([])
})

it('en un iPhone también imprime por el panel, y si Safari no lo deja abrir, lo descarga', async () => {
  navegador({ userAgent: IPHONE, canShare: () => true, share: async () => { throw new DOMException('', 'NotAllowedError') } })
  const { imprimir } = await mandar({ soloImprimir: true })
  await imprimir!()
  expect(bajados).toEqual(['Obra.pdf'])
})
