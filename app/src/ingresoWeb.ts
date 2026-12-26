import { CLIENTE } from './ingreso'
import { leerIngreso } from './web'

const GOOGLE: string = import.meta.env.VITE_GOOGLE ?? 'https://accounts.google.com/o/oauth2/v2/auth'
const IDA = 'ingreso-ida'
const CREDENCIAL = 'credencial'
const MARGEN = 5 * 60_000

/** Una obra y cuántas páginas tiene, para seguir convirtiéndola al volver. */
export type PorConvertir = [id: string, paginas: number]
interface Ida { nonce: string; lugar: Lugar | null; convertir?: PorConvertir }
interface Lugar { obra?: string; lista?: string }

export interface Vuelta { credencial?: string; falla?: string; convertir?: PorConvertir }

/**
 * Lleva a Google, que vuelve a esta misma página con la credencial en la dirección.
 * No usa otra ventana: desde el ícono de inicio de un iPhone, esa ventana no puede responder.
 */
export function irAGoogle(convertir?: PorConvertir): Promise<never> {
  const nonce = crypto.randomUUID()
  localStorage.setItem(IDA, JSON.stringify({ nonce, lugar: history.state, convertir } satisfies Ida))
  const cuenta = convertir && leerIngreso()?.cuenta
  location.assign(`${GOOGLE}?${new URLSearchParams({
    client_id: CLIENTE,
    redirect_uri: new URL('./', document.baseURI).href,
    response_type: 'id_token',
    scope: 'openid email',
    nonce,
    state: nonce,
    // Para convertir alcanza con la cuenta que ya entró. Para entrar, se elige.
    ...(cuenta ? { login_hint: cuenta } : { prompt: 'select_account' }),
  })}`)
  // Si esta página se vuelve a ver, se cerró Google sin ingresar. Antes de irse no pasa ninguna de las dos cosas.
  return new Promise((_, falla) => {
    const volver = () => {
      if (document.visibilityState !== 'visible') return
      removeEventListener('pageshow', volver)
      document.removeEventListener('visibilitychange', volver)
      falla(new Error('No se completó el ingreso con Google.'))
    }
    addEventListener('pageshow', volver)
    document.addEventListener('visibilitychange', volver)
  })
}

function leerCredencial(credencial: string): { nonce?: string; exp?: number } {
  try {
    return JSON.parse(atob(credencial.split('.')[1]!.replaceAll('-', '+').replaceAll('_', '/')))
  } catch {
    return {}
  }
}

/** Lo que trajo Google, si se está volviendo de ahí. La credencial no queda en la dirección ni en el historial. */
export function recogerVuelta(): Vuelta | undefined {
  const traido = new URLSearchParams(location.hash.slice(1))
  const credencial = traido.get('id_token')
  if (!credencial && !traido.has('error')) return
  const ida = JSON.parse(localStorage.getItem(IDA) ?? 'null') as Ida | null
  localStorage.removeItem(IDA)
  history.replaceState({}, '', location.pathname)
  if (!ida || traido.get('state') !== ida.nonce) return { falla: 'El ingreso no se completó. Probá de nuevo.' }
  // Atrás vuelve de la obra a la lista, y de la lista a la biblioteca.
  const { obra, lista } = ida.lugar ?? {}
  if (obra && lista) history.pushState({ lista }, '')
  if (obra || lista) history.pushState(ida.lugar, '')
  if (!credencial || leerCredencial(credencial).nonce !== ida.nonce) return { falla: 'No se completó el ingreso con Google.' }
  sessionStorage.setItem(CREDENCIAL, credencial)
  return { credencial, convertir: ida.convertir }
}

/** La credencial de esta visita si todavía sirve. Dura una hora. Si no, va a buscar otra y la conversión sigue al volver. */
export function credencialEnLaWeb(convertir?: PorConvertir): Promise<string> {
  const credencial = sessionStorage.getItem(CREDENCIAL)
  if (credencial && (leerCredencial(credencial).exp ?? 0) * 1000 > Date.now() + MARGEN) return Promise.resolve(credencial)
  return irAGoogle(convertir)
}

export const olvidarCredencial = () => sessionStorage.removeItem(CREDENCIAL)
