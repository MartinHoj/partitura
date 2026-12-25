import { expect, it } from 'vitest'
import { ordenarListas, type Lista } from './datos'
import { recorrer } from './recorrido'
import { nombrarFecha } from './texto'

it('dice el lugar en la lista y las obras de al lado', () => {
  expect(recorrer(['a', 'b', 'c'], 'a')).toEqual({ puesto: 1, total: 3, anterior: undefined, siguiente: 'b' })
  expect(recorrer(['a', 'b', 'c'], 'c')).toEqual({ puesto: 3, total: 3, anterior: 'b', siguiente: undefined })
  expect(recorrer(['a'], 'otra')).toBeUndefined()
})

it('pone primero lo que viene, después lo que no tiene fecha y al final lo que pasó', () => {
  const listas = [['ayer', '2027-04-17'], ['sin fecha', undefined], ['en mayo', '2027-05-02'], ['hoy', '2027-04-18'], ['el año pasado', '2026-12-01'], ['más nueva', undefined]]
    .map(([nombre, fecha], creada) => ({ id: nombre, nombre, fecha, creada }) as Lista)
  expect(ordenarListas(listas, '2027-04-18').map((l) => l.nombre)).toEqual(['hoy', 'en mayo', 'más nueva', 'sin fecha', 'ayer', 'el año pasado'])
})

it('nombra la fecha sin correrla de día', () => {
  expect(nombrarFecha('2027-04-01', '2027-03-10')).toBe('1 de abril')
  expect(nombrarFecha('2027-01-31', '2026-12-25')).toBe('31 de enero de 2027')
})
