import { expect, test } from 'vitest'
import { mostrarDibujo, seguirDibujo } from './Cargando'

test('al pasar de una espera a otra, el dibujo sigue donde estaba', () => {
  let ahora = 1000
  const reloj = () => ahora
  expect(seguirDibujo(ahora)).toBe(0)
  const sacarPrimera = mostrarDibujo(reloj)

  // La segunda pantalla se arma antes de que se vaya la primera.
  ahora = 1400
  expect(seguirDibujo(ahora)).toBe(400)
  sacarPrimera()
  const sacarSegunda = mostrarDibujo(reloj)

  // O un instante después.
  ahora = 1600
  sacarSegunda()
  expect(seguirDibujo(1700)).toBe(700)
})

test('abrir otra obra más tarde lo empieza de nuevo', () => {
  const sacar = mostrarDibujo(() => 5000)
  sacar()
  expect(seguirDibujo(9000)).toBe(0)
})
