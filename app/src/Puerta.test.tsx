// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Vuelta } from './ingresoWeb'

const INGRESO = { cuenta: 'c1', llave: 'k1' }
const servidor = { autoriza: true, conecta: true, sigue: true }
const convertir = vi.fn()
const activar = vi.fn(async () => undefined)
let activa = false
let raiz: Root | undefined

class Rechazo extends Error { constructor(readonly estado: number) { super() } }

beforeEach(() => {
  vi.resetModules() // La puerta entra una sola vez por visita: cada prueba es otra visita.
  Object.assign(servidor, { autoriza: true, conecta: true, sigue: true })
  activa = false
  convertir.mockClear()
  activar.mockClear()
  localStorage.clear()
  history.replaceState({}, '', '/app/')
  vi.stubEnv('MODE', 'web')
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.doMock('./conversion', () => ({ convertir }))
  vi.doMock('./Cargando', () => ({ Cargando: ({ texto }: { texto: string }) => texto }))
  vi.doMock('./sincro', () => ({
    Rechazo, activar, haySincro: true, cambiarLlave: vi.fn(), estaActiva: () => activa,
    pedirLlave: async () => {
      if (!servidor.conecta) throw new TypeError()
      if (!servidor.autoriza) throw new Rechazo(403)
      return INGRESO
    },
    sigueAutorizada: async () => servidor.sigue,
  }))
})
afterEach(async () => {
  await act(async () => raiz?.unmount())
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

async function visitar(vuelta?: Vuelta) {
  const { Puerta } = await import('./Puerta')
  const lugar = document.body.appendChild(document.createElement('div'))
  raiz = createRoot(lugar)
  await act(async () => raiz!.render(<Puerta vuelta={vuelta}>la app</Puerta>))
}
const texto = () => document.body.textContent
const tocar = (nombre: string) => act(async () => [...document.querySelectorAll('button')].find((b) => b.textContent === nombre)!.click())
const guardar = () => localStorage.setItem('ingreso', JSON.stringify(INGRESO))

it('sin ingresar no muestra la app', async () => {
  await visitar()
  expect(texto()).toContain('Entrar a Partitura')
  expect(texto()).not.toContain('la app')
})

it('al volver de Google pregunta por la copia en línea y entra', async () => {
  await visitar({ credencial: 'x' })
  expect(texto()).toContain('¿Usar la copia en línea?')
  expect(activar).not.toHaveBeenCalled()
  await tocar('Usar la copia en línea')
  expect(activar).toHaveBeenCalledOnce()
  expect(texto()).toBe('la app')
})

it('no vuelve a preguntar por la copia si ya se dijo que no', async () => {
  localStorage.setItem('sin-copia', INGRESO.cuenta)
  await visitar({ credencial: 'x' })
  expect(texto()).toBe('la app')
})

it('rechaza una cuenta que no está autorizada', async () => {
  servidor.autoriza = false
  await visitar({ credencial: 'x' })
  expect(texto()).toContain('Esta cuenta no está autorizada')
  expect(localStorage.getItem('ingreso')).toBeNull()
})

it('sin internet no se puede ingresar por primera vez, y lo dice', async () => {
  servidor.conecta = false
  await visitar({ credencial: 'x' })
  expect(texto()).toContain('No hay conexión')
})

it('con el ingreso hecho abre directo, y si se quitó el permiso, lo pide de nuevo', async () => {
  guardar()
  await visitar()
  expect(texto()).toBe('la app')
  await act(async () => raiz!.unmount())
  servidor.sigue = false
  await visitar()
  expect(texto()).toContain('Hay que ingresar de nuevo')
  expect(localStorage.getItem('ingreso')).toBeNull()
})

it('no interrumpe una obra abierta', async () => {
  guardar()
  servidor.sigue = false
  history.replaceState({ obra: 'a' }, '')
  await visitar()
  expect(texto()).toBe('la app')
})

it('si se había ido a Google para convertir, sigue con eso', async () => {
  guardar()
  await visitar({ credencial: 'x', convertir: ['a', 3] })
  expect(texto()).toBe('la app')
  expect(convertir).toHaveBeenCalledWith('a', 3)
})

it('en un iPhone primero propone agregarla al inicio', async () => {
  vi.stubGlobal('navigator', { userAgent: 'iPhone', maxTouchPoints: 5 })
  await visitar()
  expect(texto()).toContain('Agregar a inicio')
  await tocar('Seguir en el navegador')
  expect(texto()).toContain('Entrar a Partitura')
})
