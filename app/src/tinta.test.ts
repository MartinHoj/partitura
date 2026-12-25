import { expect, it } from 'vitest'
import type { Marca } from './datos'
import { cuadroDeMarcas, elegirRecorte } from './lamina'
import { ENTERA, medirTinta, type Recorte } from './tinta'

const [ANCHO, ALTO] = [480, 679]
type Pintar = (x0: number, y0: number, x1: number, y1: number, alfa?: number) => void

function hoja(dibujo: (pintar: Pintar) => void, papel = 0) {
  const p = new Uint8Array(ANCHO * ALTO).fill(papel)
  dibujo((x0, y0, x1, y1, alfa = 255) => {
    for (let y = y0; y < y1; y++) p.fill(alfa, y * ANCHO + x0, y * ANCHO + x1)
  })
  return medirTinta(p, ANCHO, ALTO)
}

/** Un pentagrama de líneas finas, con algunas notas. */
const pentagrama = (pintar: Pintar, y: number, x0 = 60, x1 = 420) => {
  for (let l = 0; l < 5; l++) pintar(x0, y + l * 4, x1, y + l * 4 + 1, 110)
  for (let x = x0 + 10; x < x1 - 10; x += 40) pintar(x, y + 6, x + 5, y + 10)
}
const enPixeles = (r: Recorte) => [r.x0 * ANCHO, r.y0 * ALTO, r.x1 * ANCHO, r.y1 * ALTO].map(Math.round)

it('encuentra la música y le deja un poco de aire', () => {
  expect(enPixeles(hoja((p) => { pentagrama(p, 100); pentagrama(p, 500) }).recorte)).toEqual([53, 93, 427, 524])
})

it('en una página vacía muestra la hoja entera', () => {
  expect(hoja(() => {}).recorte).toEqual(ENTERA)
})

it('una página sin margen queda igual', () => {
  expect(hoja((p) => { pentagrama(p, 0, 0, ANCHO); pentagrama(p, ALTO - 17, 0, ANCHO) }).recorte).toEqual(ENTERA)
})

it('ignora motas, el papel gris y la sombra del borde de un escaneo', () => {
  const r = hoja((p) => {
    pentagrama(p, 100)
    pentagrama(p, 500)
    p(0, 0, 14, ALTO)
    p(0, ALTO - 9, ANCHO, ALTO)
    for (let i = 0; i < 40; i++) p(20 + ((i * 97) % 440), 30 + ((i * 53) % 620), 22 + ((i * 97) % 440), 32 + ((i * 53) % 620))
  }, 25).recorte
  // Una mota pegada a la música puede correr el borde un píxel.
  enPixeles(r).forEach((v, i) => expect(Math.abs(v - [53, 93, 427, 524][i]!)).toBeLessThanOrEqual(2))
})

it('una digitación arriba del pentagrama entra, y una mota igual lejos de la música no', () => {
  const r = hoja((p) => { pentagrama(p, 100); pentagrama(p, 500); p(200, 86, 203, 91); p(20, 300, 24, 302) }).recorte
  expect(enPixeles(r)).toEqual([53, 79, 427, 524])
})

it('la sombra no se lleva un pentagrama que la toca', () => {
  const r = hoja((p) => { p(0, 0, 14, ALTO); pentagrama(p, 100, 10, 420); pentagrama(p, 500, 10, 420) }).recorte
  expect(enPixeles(r)[0]).toBeLessThan(20)
})

it('mide cuánta tinta hay en cada fila', () => {
  const { filas } = hoja((p) => pentagrama(p, 100))
  expect([filas[98], filas[104]! > 0.7, filas[130]]).toEqual([0, true, 0])
})

const parada = { ancho: 601, alto: 841 }
const A4 = Math.SQRT2
const marca = (x: number, y: number, extra: Partial<Marca> = {}): Marca =>
  ({ id: 'm', obraId: 'o', version: 'pdf', herramienta: 'lapiz', grosor: 0.002, creada: 0, tramos: [{ compas: 'p1', pentagrama: 0, puntos: [{ x, y }, { x: x + 0.01, y }] }], ...extra })

it('no recorta si se gana menos del 3 %', () => {
  expect(elegirRecorte({ x0: 0.01, y0: 0.01, x1: 0.99, y1: 0.99 }, undefined, parada, A4)).toEqual(ENTERA)
  const r = { x0: 0.1, y0: 0.1, x1: 0.9, y1: 0.9 }
  expect(elegirRecorte(r, undefined, parada, A4)).toEqual(r)
})

it('una anotación en el margen agranda el recorte, solo en su página', () => {
  const r = { x0: 0.1, y0: 0.1, x1: 0.9, y1: 0.9 }
  const con = elegirRecorte(r, cuadroDeMarcas([marca(0.03, 0.5)], 1, A4), parada, A4)
  expect(con.x0).toBeLessThan(0.03)
  expect([con.y0, con.x1, con.y1]).toEqual([0.1, 0.9, 0.9])
  expect(cuadroDeMarcas([marca(0.03, 0.5)], 2, A4)).toBeUndefined()
})

it('un texto cuenta hasta su última letra', () => {
  const corto = cuadroDeMarcas([marca(0.7, 0.5, { herramienta: 'texto', grosor: 0.02, contenido: 'f' })], 1, A4)!
  const largo = cuadroDeMarcas([marca(0.7, 0.5, { herramienta: 'texto', grosor: 0.02, contenido: 'respirar acá' })], 1, A4)!
  expect(largo.x1 - corto.x1).toBeGreaterThan(0.15)
})
