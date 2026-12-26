// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import corazon from './corazon.svg?raw'
import { LogoAnimado } from './LogoAnimado'

it('termina en el mismo logo que usa la app', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const lugar = document.createElement('div')
  const raiz = createRoot(lugar)
  await act(async () => raiz.render(<LogoAnimado />))
  const { shadowRoot } = lugar.querySelector('.logoAnimado')!
  // Si cambia el corazón, hay que volver a armarlo: node marca/armar.mjs
  const trazos = [...corazon.matchAll(/<path class="clave \w+" d="([^"]+)"/g)].map((t) => t[1])
  expect(trazos).toHaveLength(2)
  expect([...shadowRoot!.querySelectorAll('path.clave')].map((t) => t.getAttribute('d'))).toEqual(trazos)
  expect(shadowRoot!.querySelector('svg')!.hasAttribute('color')).toBe(false)
  await act(async () => raiz.unmount())
})
