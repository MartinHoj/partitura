import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  // El instructivo está afuera de la app, en docs.
  server: { fs: { allow: ['.', '../docs'] } },
  worker: { format: 'es' },
  // Una prueba lee los colores de los temas.
  test: { css: { include: /estilo\.css/ } },
  build: { target: 'es2022', chunkSizeWarningLimit: 9000 },
})
