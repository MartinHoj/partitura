import { expect, it, vi } from 'vitest'

vi.mock('./motor', () => ({}))
vi.mock('./pdf', () => ({}))
const { nombrar } = await import('./armarExportado')
const { nombresPosibles } = await import('./salida')

it('el nombre dice qué tiene adentro', () => {
  const obra = { titulo: 'Ave verum' }
  expect(nombrar(obra, { version: 'pdf', conMarcas: false })).toBe('Ave verum.pdf')
  expect(nombrar(obra, { version: 'pdf', conMarcas: true })).toBe('Ave verum (anotada).pdf')
  expect(nombrar(obra, { version: 'digital', conMarcas: true })).toBe('Ave verum (digital, anotada).pdf')
})

it('saca del título lo que Android no acepta en un nombre', () => {
  const con = (titulo: string) => nombrar({ titulo }, { version: 'pdf', conMarcas: false })
  expect(con('Señor: ¿adónde / hacia? "Op. 3"')).toBe('Señor ¿adónde hacia Op. 3.pdf')
  expect(con('Fin...')).toBe('Fin.pdf')
  expect(con('???')).toBe('Partitura.pdf')
  expect(con('a'.repeat(300)).length).toBe(104)
})

it('si el nombre está ocupado, agrega un número antes de la extensión', () => {
  expect(nombresPosibles('Op. 3 (anotada).pdf').slice(0, 3)).toEqual(['Op. 3 (anotada).pdf', 'Op. 3 (anotada) 2.pdf', 'Op. 3 (anotada) 3.pdf'])
})
