// Arma conversor.tgz, lo que la función copia en cada máquina temporal.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const raiz = fileURLToPath(new URL('../../conversor/', import.meta.url))
const salida = fileURLToPath(new URL('../conversor.tgz', import.meta.url))
const archivos = ['main.py', 'pyproject.toml', 'uv.lock', '.python-version', 'partitura_conversor']
execFileSync('tar', ['--exclude', '__pycache__', '-czf', salida, '-C', raiz, ...archivos], {
  env: { ...process.env, COPYFILE_DISABLE: '1' }, // Sin esto, macOS suma archivos ocultos.
})
