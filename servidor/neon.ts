import { defineConfig } from '@neon/config/v1'

// Los correos autorizados van en .env.neon, que no se sube: neon deploy --env .env.neon
const permiso = {
  GOOGLE_CLIENTE: { value: process.env.GOOGLE_CLIENTE, required: true },
  CORREOS_AUTORIZADOS: { value: process.env.CORREOS_AUTORIZADOS, required: true },
} as const

export default defineConfig({
  functions: {
    sincro: {
      name: 'Sincronización de Partitura',
      source: './sincro/index.ts',
      env: permiso,
    },
    // El respaldo del conversor de Vercel. El permiso se lo pregunta a `sincro`.
    conversor: {
      name: 'Conversor de PDF',
      source: '../conversor',
      runtime: 'python314',
      build: 'python3 -m partitura_conversor.modelos',
    },
  },
})
