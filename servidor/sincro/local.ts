import { PGlite, type Transaction } from '@electric-sql/pglite'
import type { JWTVerifyGetKey } from 'jose'
import type { Ajustes } from '../lib/permiso.ts'
import { TABLAS, type Base } from './base.ts'
import { crearServicio } from './servicio.ts'

const sobre = (c: PGlite | Transaction): Base => ({
  consultar: async <T>(sql: string, valores?: unknown[]) => (await c.query<T>(sql, valores)).rows,
  juntos: (tarea) => (c instanceof PGlite ? c.transaction((t) => tarea(sobre(t))) as Promise<never> : tarea(sobre(c))),
})

/** El mismo servicio, con un Postgres en memoria. Para las pruebas y para desarrollar sin tocar Neon. `antes` deja la base como estaba en una versión anterior. */
export async function crearLocal(ajustes: () => Ajustes, claves?: JWTVerifyGetKey, antes = '') {
  const db = new PGlite()
  await db.exec(antes)
  await db.exec(TABLAS)
  await db.exec(TABLAS) // En Neon se corre en cada arranque: tiene que poder repetirse.
  const base = sobre(db)
  return crearServicio(async () => base, ajustes, claves)
}
