import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [
    react(),
    // El corazón se ve desde el arranque, antes de que cargue el resto.
    { name: 'corazon', transformIndexHtml: (html) => html.replace('<!-- corazon.svg -->', () => readFileSync(new URL('src/corazon.svg', import.meta.url), 'utf8').replace(/<mask.*<\/mask>\n/g, '')) },
  ],
  // El instructivo está afuera de la app, en docs.
  server: { fs: { allow: ['.', '../docs'] } },
  worker: { format: 'es' },
  // Una prueba lee los colores de los temas.
  test: { css: { include: /estilo\.css/ } },
  build: { target: 'es2022', chunkSizeWarningLimit: 9000 },
})
