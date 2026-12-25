import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  // El instructivo está afuera de la app, en docs.
  server: { fs: { allow: ['.', '../docs'] } },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 9000 },
})
