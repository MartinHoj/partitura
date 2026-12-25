// Copia los recursos que PDF.js pide mientras lee: fuentes, codificaciones y decodificadores de imagen.
import { cpSync, rmSync } from 'node:fs'

const origen = new URL('../node_modules/pdfjs-dist/', import.meta.url)
const destino = new URL('../public/pdfjs/', import.meta.url)
rmSync(destino, { recursive: true, force: true })
for (const carpeta of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  cpSync(new URL(carpeta, origen), new URL(carpeta, destino), { recursive: true })
}
