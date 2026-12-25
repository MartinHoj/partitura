import { attachDatabasePool } from '@neon/functions'
import pg from 'pg'
import { TABLAS, type Base } from './base.ts'
import { crearServicio } from './servicio.ts'

const conexiones = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 })
attachDatabasePool(conexiones)

const sobre = (c: pg.Pool | pg.PoolClient): Base => ({
  consultar: async (sql, valores) => (await c.query(sql, valores)).rows,
  async juntos(tarea) {
    const uno = await conexiones.connect()
    try {
      await uno.query('begin')
      const r = await tarea(sobre(uno))
      await uno.query('commit')
      return r
    } catch (e) {
      await uno.query('rollback').catch(() => undefined)
      throw e
    } finally {
      uno.release()
    }
  },
})

const base = sobre(conexiones)
let lista: Promise<Base> | undefined

/** Crea las tablas si faltan. El candado evita que dos arranques lo hagan a la vez. */
const preparar = () => (lista ??= base.juntos(async (t) => {
  await t.consultar('select pg_advisory_xact_lock(74118)')
  await t.consultar(TABLAS)
}).then(() => base, (e: unknown) => {
  lista = undefined
  throw e
}))

export default crearServicio(preparar, () => ({ cliente: process.env.GOOGLE_CLIENTE, autorizados: process.env.CORREOS_AUTORIZADOS }))
