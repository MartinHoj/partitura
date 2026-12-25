import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'

const CLAVES_DE_GOOGLE = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))

export class Rechazo extends Error {
  readonly estado: number
  readonly motivo: string
  constructor(estado: number, motivo: string, mensaje: string) {
    super(mensaje)
    this.estado = estado
    this.motivo = motivo
  }
}

export interface Ajustes {
  /** Identificador de la app en Google. La credencial tiene que estar emitida para ella. */
  cliente: string | undefined
  /** Correos separados por coma. Vacío: no entra nadie. */
  autorizados: string | undefined
}

export interface Persona {
  /** El identificador que Google le da a la cuenta. No cambia aunque cambie el correo. */
  cuenta: string
  correo: string
}

/** Verifica la credencial de Google y devuelve de quién es, solo si está autorizado. */
export async function verificar(encabezado: string | null, ajustes: Ajustes, claves: JWTVerifyGetKey = CLAVES_DE_GOOGLE): Promise<Persona> {
  const credencial = /^Bearer (\S+)$/.exec(encabezado ?? '')?.[1]
  if (!credencial || !ajustes.cliente) throw new Rechazo(401, 'sin_ingreso', 'Ingresá con tu cuenta de Google.')
  const { payload } = await jwtVerify(credencial, claves, {
    audience: ajustes.cliente,
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    algorithms: ['RS256'],
    requiredClaims: ['exp', 'sub'],
  }).catch((e: unknown) => {
    // Sin conexión con Google no se puede decir que la credencial sea mala.
    if (e instanceof TypeError || (e as { code?: string }).code === 'ERR_JWKS_TIMEOUT') throw e
    throw new Rechazo(401, 'sin_ingreso', 'El ingreso venció. Ingresá de nuevo.')
  })
  const correo = typeof payload.email === 'string' ? payload.email.toLowerCase() : ''
  const autorizados = (ajustes.autorizados ?? '').toLowerCase().split(',').map((c) => c.trim()).filter(Boolean)
  if (!correo || payload.email_verified !== true || !autorizados.includes(correo)) {
    throw new Rechazo(403, 'no_autorizado', 'Esta cuenta no está autorizada.')
  }
  return { cuenta: payload.sub!, correo }
}
