import type { SocialLoginPlugin } from '@capgo/capacitor-social-login'

/**
 * Identificador de Partitura en Google, del tipo "aplicación web". Es público.
 * La lista de cuentas autorizadas está en el servidor.
 */
const CLIENTE: string =
  import.meta.env.VITE_GOOGLE_CLIENTE ?? '1043796037756-vuur3790diqu74vvpe3ntb5nqm5ve00v.apps.googleusercontent.com'

export const hayIngreso = CLIENTE !== ''

let listo: Promise<SocialLoginPlugin> | undefined

async function preparar(): Promise<SocialLoginPlugin> {
  const { SocialLogin } = await import('@capgo/capacitor-social-login')
  await SocialLogin.initialize({ google: { webClientId: CLIENTE, skipAuthOnlyAuthorizationAfterSignIn: true } })
  return SocialLogin
}

/**
 * Pide a Google una credencial para el servidor. Dura una hora y no se guarda.
 * Si la persona ya había ingresado, Android la da sin preguntar.
 */
export async function pedirCredencial(): Promise<string> {
  const google = await (listo ??= preparar().catch((e: unknown) => {
    listo = undefined
    throw e
  }))
  // Si no hay una cuenta ya usada, el complemento pasa solo a la pantalla para elegir otra.
  const options = { style: 'bottom', filterByAuthorizedAccounts: true, autoSelectEnabled: true } as const
  const { result } = await google.login({ provider: 'google', options })
    .catch((e: unknown) => {
      console.warn('Ingreso con Google', e)
      throw new Error('No se completó el ingreso con Google.')
    })
  if (!('idToken' in result) || !result.idToken) throw new Error('Google no confirmó la cuenta. Probá de nuevo.')
  return result.idToken
}
