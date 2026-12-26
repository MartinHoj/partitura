import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitest/config'

/** Lo que hace que la versión web se pueda agregar al inicio. */
const PARA_EL_INICIO = [
  { tag: 'link', attrs: { rel: 'manifest', href: 'manifest.webmanifest' } },
  { tag: 'link', attrs: { rel: 'apple-touch-icon', href: 'icono-iphone.png' } },
  { tag: 'meta', attrs: { name: 'apple-mobile-web-app-title', content: 'Partitura' } },
]

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    // El corazón se ve desde el arranque, antes de que cargue el resto.
    { name: 'corazon', transformIndexHtml: (html) => html.replace('<!-- corazon.svg -->', () => readFileSync(new URL('src/corazon.svg', import.meta.url), 'utf8').replace(/<mask.*<\/mask>\n/g, '')) },
    { name: 'inicio', transformIndexHtml: () => (mode === 'web' ? PARA_EL_INICIO : []) },
  ],
  // El instructivo y el logo animado están afuera de la app.
  server: { fs: { allow: ['.', '../docs', '../marca'] } },
  worker: { format: 'es' },
  // Una prueba lee los colores de los temas.
  test: { css: { include: /estilo\.css/ } },
  build: { target: 'es2022', chunkSizeWarningLimit: 9000 },
}))
