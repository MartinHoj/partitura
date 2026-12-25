import { createHash, randomBytes } from 'node:crypto'
import { APIError, Sandbox } from '@vercel/sandbox'
import { Rechazo } from './permiso.ts'

const PUERTO = 8000
const CARPETA = '/vercel/sandbox/conversor'
/** El plan gratuito corta a los 45 minutos. */
const MAX_MINUTOS = 45
export const MAX_PAGINAS = 40

const PREPARAR = `set -e
mkdir -p ${CARPETA} && tar xzf /vercel/sandbox/conversor.tgz -C ${CARPETA} && cd ${CARPETA}
uv sync --frozen --no-dev --group servidor --quiet & pid=$!
python3 -m partitura_conversor.modelos >/dev/null
wait $pid`

export interface Maquina { nombre: string; url: string; clave: string; vence: number }

/** El correo no aparece en el nombre: solo una huella, para encontrar las máquinas de esa persona. */
const prefijo = (correo: string) => `conv-${createHash('sha256').update(correo).digest('hex').slice(0, 12)}-`
const NOMBRE = /^conv-[0-9a-f]{12}-[0-9a-f]{32}$/

/** Una página tarda medio minuto. Se deja el doble, porque el cupo se gasta trabajando y no esperando. */
export const minutos = (paginas: number) => Math.min(MAX_MINUTOS, 4 + paginas)

export async function crear(correo: string, paginas: number, conversor: Buffer): Promise<Maquina> {
  await borrarLasDe(correo)
  const clave = randomBytes(32).toString('hex')
  const nombre = prefijo(correo) + randomBytes(16).toString('hex')
  const duracion = minutos(paginas) * 60_000
  const vence = Date.now() + duracion
  const maquina = await Sandbox.create({
    name: nombre,
    architecture: 'amd64',
    resources: { vcpus: 1 },
    persistent: false,
    timeout: duracion,
    ports: [PUERTO],
  }).catch(explicarCupo)
  try {
    await maquina.writeFiles([{ path: '/vercel/sandbox/conversor.tgz', content: conversor }])
    const preparada = await maquina.runCommand('bash', ['-c', PREPARAR])
    if (preparada.exitCode !== 0) throw new Error(`No se pudo preparar la máquina: ${(await preparada.stderr()).slice(-800)}`)
    // Ya no necesita internet. Un PDF malicioso no podría mandar nada afuera.
    await maquina.update({ networkPolicy: 'deny-all' })
    await maquina.runCommand({
      cmd: '.venv/bin/uvicorn',
      args: ['main:app', '--host', '0.0.0.0', '--port', String(PUERTO), '--no-access-log'],
      cwd: CARPETA,
      env: { CLAVE_CONVERSOR: clave },
      detached: true,
    })
    const url = maquina.domain(PUERTO)
    await esperar(url)
    return { nombre, url, clave, vence }
  } catch (e) {
    await maquina.delete().catch(() => undefined)
    throw e
  }
}

/** El nombre es al azar y solo lo conoce quien creó la máquina, así que alcanza como permiso. */
export async function borrar(nombre: string): Promise<void> {
  if (!NOMBRE.test(nombre)) throw new Rechazo(422, 'nombre_invalido', 'Ese nombre no es válido.')
  const maquina = await Sandbox.get({ name: nombre, resume: false }).catch((e: unknown) => {
    if (e instanceof APIError && e.response.status === 404) return undefined
    throw e
  })
  await maquina?.delete()
}

/** Cada persona usa una máquina por vez. Si quedó una de un intento anterior, se borra. */
async function borrarLasDe(correo: string): Promise<void> {
  const lista = await Sandbox.list({ namePrefix: prefijo(correo), sortBy: 'name' })
  await Promise.all((await lista.toArray()).map((m) => borrar(m.name)))
}

async function esperar(url: string): Promise<void> {
  for (let intento = 0; intento < 40; intento++) {
    // Sin la clave responde 401: con eso alcanza para saber que está lista.
    const respuesta = await fetch(`${url}/pdf`, { method: 'PUT' }).catch(() => undefined)
    if (respuesta?.status === 401) return
    await new Promise((listo) => setTimeout(listo, 250))
  }
  throw new Error('La máquina no respondió a tiempo.')
}

function explicarCupo(e: unknown): never {
  if (e instanceof APIError && [402, 429].includes(e.response.status)) {
    throw new Rechazo(503, 'sin_cupo', 'Se terminó el cupo gratuito para convertir. Probá más adelante.')
  }
  throw e
}
