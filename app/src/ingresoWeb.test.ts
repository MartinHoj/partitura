// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { credencialEnLaWeb, irAGoogle, recogerVuelta, type PorConvertir } from './ingresoWeb'

const armar = (datos: object) => `x.${btoa(JSON.stringify(datos)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')}.x`
const enUnaHora = () => Math.floor(Date.now() / 1000) + 3600
let pedida: URLSearchParams | undefined

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  history.replaceState({}, '', '/app/')
  pedida = undefined
  // jsdom no navega: alcanza con saber a dónde iba.
  const { location: real } = window
  vi.stubGlobal('location', {
    get hash() { return real.hash },
    get pathname() { return real.pathname },
    assign: (url: string) => { pedida = new URL(url).searchParams },
  })
})
afterEach(() => vi.unstubAllGlobals())

/** Va a Google y vuelve, con lo que Google agregue. */
function idaYVuelta(cambios: { state?: string; nonce?: string; error?: string } = {}, convertir?: PorConvertir) {
  irAGoogle(convertir).catch(() => undefined)
  const nonce = pedida!.get('nonce')!
  const credencial = armar({ nonce: cambios.nonce ?? nonce, exp: enUnaHora() })
  const trae: Record<string, string> = cambios.error ? { error: cambios.error } : { id_token: credencial }
  history.replaceState({}, '', `/app/#${new URLSearchParams({ state: cambios.state ?? nonce, ...trae })}`)
  return { credencial, vuelta: recogerVuelta() }
}

it('trae la credencial y no la deja en la dirección', () => {
  const { credencial, vuelta } = idaYVuelta()
  expect(vuelta).toEqual({ credencial, convertir: undefined })
  expect(location.hash).toBe('')
  expect(pedida!.get('redirect_uri')).toBe('http://localhost:3000/app/')
  expect([pedida!.get('response_type'), pedida!.get('prompt')]).toEqual(['id_token', 'select_account'])
})

it('sin volver de Google no hace nada', () => {
  expect(recogerVuelta()).toBeUndefined()
  history.replaceState({}, '', '/app/#algo')
  expect(recogerVuelta()).toBeUndefined()
})

it('rechaza una credencial que no se pidió desde acá', () => {
  expect(idaYVuelta({ state: 'otro' }).vuelta).toEqual({ falla: 'El ingreso no se completó. Probá de nuevo.' })
  expect(idaYVuelta({ nonce: 'otro' }).vuelta).toEqual({ falla: 'No se completó el ingreso con Google.' })
  history.replaceState({}, '', `/app/#id_token=${armar({})}&state=x`)
  expect(recogerVuelta()?.credencial).toBeUndefined()
  expect([sessionStorage.length, location.hash]).toEqual([0, ''])
})

it('si se cancela en Google, lo dice', () => {
  expect(idaYVuelta({ error: 'access_denied' }).vuelta).toEqual({ falla: 'No se completó el ingreso con Google.' })
})

it('vuelve a la obra que estaba abierta y sigue con la conversión', () => {
  history.replaceState({ obra: 'a', lista: 'l' }, '')
  expect(idaYVuelta({}, ['a', 3]).vuelta!.convertir).toEqual(['a', 3])
  expect(history.state).toEqual({ obra: 'a', lista: 'l' })
})

it('usa la misma credencial mientras sirva, y si no, pide otra', async () => {
  const { credencial } = idaYVuelta()
  pedida = undefined
  expect(await credencialEnLaWeb()).toBe(credencial)
  sessionStorage.setItem('credencial', armar({ exp: Math.floor(Date.now() / 1000) + 60 }))
  credencialEnLaWeb(['a', 2]).catch(() => undefined)
  await vi.waitFor(() => expect(pedida).toBeDefined())
})

it('si se vuelve sin ingresar, avisa en lugar de esperar para siempre', async () => {
  const ida = irAGoogle(['a', 2])
  dispatchEvent(new Event('pageshow'))
  await expect(ida).rejects.toThrow('No se completó el ingreso con Google.')
})
