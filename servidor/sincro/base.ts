/** Lo mínimo que se usa de Postgres, para poder probar sin un servidor. */
export interface Base {
  consultar<T>(sql: string, valores?: unknown[]): Promise<T[]>
  /** Todo o nada. */
  juntos<T>(tarea: (b: Base) => Promise<T>): Promise<T>
}

export const TABLAS = `
create table if not exists cuentas (
  id text primary key,
  orden bigint not null default 0
);
-- La llave que usa cada tablet. Se guarda solo su huella, y la del correo, para poder quitar el permiso.
create table if not exists llaves (
  huella text primary key,
  cuenta text not null references cuentas on delete cascade,
  correo text not null,
  vence timestamptz not null
);
-- Obras y marcas. "orden" numera los cambios de cada cuenta: con eso cada tablet pide solo lo nuevo.
create table if not exists registros (
  cuenta text not null references cuentas on delete cascade,
  tipo text not null check (tipo in ('obra', 'marca')),
  id text not null,
  obra text not null,
  cambiada bigint not null,
  borrada boolean not null,
  datos jsonb not null,
  orden bigint not null,
  primary key (cuenta, tipo, id)
);
create index if not exists registros_por_orden on registros (cuenta, orden);
create index if not exists registros_por_obra on registros (cuenta, obra);
create table if not exists archivos (
  cuenta text not null references cuentas on delete cascade,
  obra text not null,
  version text not null check (version in ('pdf', 'digital')),
  cambiado bigint not null,
  contenido bytea not null,
  primary key (cuenta, obra, version)
);
`
