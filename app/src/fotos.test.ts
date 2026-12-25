import { expect, it } from 'vitest'
import { agrupar, armarPdf, tituloDeFotos } from './fotos'

const JPEG = [0xff, 0xd8, 0xff, 0xe0]
const archivo = (nombre: string, ...bytes: number[]) => new File([new Uint8Array(bytes)], nombre)

it('junta las fotos en una obra, en orden, y deja aparte lo demás', async () => {
  const pdf = archivo('a.pdf', 0x25, 0x50, 0x44, 0x46)
  const grupos = await agrupar([archivo('hoja 10', ...JPEG), pdf, archivo('hoja 2', 0x89, 0x50, 0x4e, 0x47), archivo('hoja 1', ...JPEG)])
  expect(grupos.map((g) => g.map((a) => a.name))).toEqual([['hoja 1', 'hoja 2', 'hoja 10'], ['a.pdf']])
})

it('no usa como título el nombre que pone la cámara', () => {
  expect(['IMG_20261224_101530.jpg', 'PXL_20261224.jpg', 'IMG-20261224-WA0003.jpg', '1000012345.png'].map(tituloDeFotos)).toEqual(Array(4).fill('Partitura en fotos'))
  expect(tituloDeFotos('Ave verum.jpg')).toBe('Ave verum')
})

it('arma un PDF cuyo índice apunta a cada objeto', async () => {
  const texto = new TextDecoder('latin1').decode(await armarPdf([
    { jpeg: new Uint8Array(JPEG), ancho: 1000, alto: 1500 },
    { jpeg: new Uint8Array(JPEG), ancho: 1500, alto: 1000 },
  ]))
  const indice = Number(/startxref\n(\d+)/.exec(texto)![1])
  expect(texto.slice(indice, indice + 4)).toBe('xref')
  const lugares = [...texto.slice(indice).matchAll(/^(\d{10}) 00000 n/gm)].map((m) => Number(m[1]))
  expect(lugares).toHaveLength(8)
  lugares.forEach((l, i) => expect(texto.slice(l)).toMatch(new RegExp(`^${i + 1} 0 obj`)))
  expect(texto).toContain('/MediaBox [0 0 595 892.50]')
  expect(texto).toContain('q 842 0 0 561.33 0 0 cm /F Do Q')
  expect(texto).toContain(`/Length 4 >>\nstream\n${String.fromCharCode(...JPEG)}\nendstream`)
})
