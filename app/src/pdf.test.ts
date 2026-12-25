import { expect, it, vi } from 'vitest'

vi.mock('pdfjs-dist/legacy/build/pdf.worker.mjs?url', () => ({ default: '' }))
const { aTinta } = await import('./pdf')

const sobreBlanco = (p: Uint8ClampedArray) => [0, 1, 2].map((c) => Math.round((p[c]! * p[3]!) / 255 + 255 - p[3]!))

it('el papel blanco queda transparente y la tinta negra, igual', () => {
  const p = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255])
  aTinta(p)
  expect([p[3], [...p.slice(4)]]).toEqual([0, [0, 0, 0, 255]])
})

it.each([[128, 128, 128], [200, 30, 60], [250, 240, 200]])('sobre blanco se ve igual que antes: %i %i %i', (...color) => {
  const p = new Uint8ClampedArray([...color, 255])
  aTinta(p)
  sobreBlanco(p).forEach((c, i) => expect(Math.abs(c - color[i]!)).toBeLessThanOrEqual(1))
})
