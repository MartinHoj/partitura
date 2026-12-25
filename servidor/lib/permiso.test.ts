import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose'
import { beforeAll, expect, test } from 'vitest'
import { verificar } from './permiso.ts'

const ajustes = { cliente: 'app-de-prueba', autorizados: 'Ana@ejemplo.com, luis@ejemplo.com' }
let clave: CryptoKey
let ajena: CryptoKey
let claves: ReturnType<typeof createLocalJWKSet>

beforeAll(async () => {
  const par = await generateKeyPair('RS256')
  clave = par.privateKey
  ajena = (await generateKeyPair('RS256')).privateKey
  claves = createLocalJWKSet({ keys: [{ ...(await exportJWK(par.publicKey)), kid: 'k', alg: 'RS256' }] })
})

function credencial(cambios: Record<string, unknown> = {}, firma = clave) {
  const ahora = Math.floor(Date.now() / 1000)
  return new SignJWT({ iss: 'https://accounts.google.com', aud: 'app-de-prueba', sub: '101', email: 'ana@ejemplo.com', email_verified: true, iat: ahora, exp: ahora + 60, ...cambios })
    .setProtectedHeader({ alg: 'RS256', kid: 'k' }).sign(firma)
}

const probar = async (c: Promise<string>, a: Parameters<typeof verificar>[1] = ajustes) => verificar(`Bearer ${await c}`, a, claves)

test('entra una cuenta autorizada, sin importar las mayúsculas', async () => {
  expect(await probar(credencial())).toEqual({ cuenta: '101', correo: 'ana@ejemplo.com' })
  expect(await probar(credencial({ email: 'LUIS@ejemplo.com' }))).toMatchObject({ correo: 'luis@ejemplo.com' })
})

test('no entra una credencial ajena, vencida o falsa', async () => {
  for (const c of [
    credencial({ aud: 'otra-app' }),
    credencial({ iss: 'https://ejemplo.com' }),
    credencial({ exp: 1 }),
    credencial({ exp: undefined }),
    credencial({ sub: undefined }),
    credencial({}, ajena),
    Promise.resolve('cualquiera'),
  ]) await expect(probar(c)).rejects.toMatchObject({ estado: 401 })
  await expect(verificar(null, ajustes, claves)).rejects.toMatchObject({ estado: 401 })
})

test('no entra una cuenta fuera de la lista o sin verificar', async () => {
  for (const c of [credencial({ email: 'otra@ejemplo.com' }), credencial({ email: undefined }), credencial({ email_verified: false })]) {
    await expect(probar(c)).rejects.toMatchObject({ estado: 403 })
  }
})

test('sin configurar no entra nadie', async () => {
  await expect(probar(credencial(), { cliente: undefined, autorizados: 'ana@ejemplo.com' })).rejects.toMatchObject({ estado: 401 })
  for (const autorizados of [undefined, '', ' , ']) {
    await expect(probar(credencial(), { cliente: 'app-de-prueba', autorizados })).rejects.toMatchObject({ estado: 403 })
    await expect(probar(credencial({ email: '' }), { cliente: 'app-de-prueba', autorizados })).rejects.toMatchObject({ estado: 403 })
  }
})
