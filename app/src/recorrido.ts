import { useEffect, useState } from 'react'
import { leerLista } from './datos'

/** Por dónde se abre una obra al pasar por una lista: al avanzar, en la primera página; al volver, en la última. */
export type Entrada = 'principio' | 'final'

/** El lugar de la obra abierta en su lista, y las que tiene al lado. */
export interface Recorrido { puesto: number; total: number; anterior?: string; siguiente?: string }

export function recorrer(obras: string[], obra: string): Recorrido | undefined {
  const i = obras.indexOf(obra)
  return i < 0 ? undefined : { puesto: i + 1, total: obras.length, anterior: obras[i - 1], siguiente: obras[i + 1] }
}

/** Una obra que todavía no llegó desde otro dispositivo se saltea. */
export function useRecorrido(lista: string | undefined, obra: string | undefined): Recorrido | undefined {
  const [obras, setObras] = useState<string[]>([])
  const leyendo = !!obra
  useEffect(() => {
    if (!lista || !leyendo) return
    let vigente = true
    leerLista(lista).then((l) => vigente && setObras(l?.obras.flatMap((o) => (typeof o === 'string' ? [] : [o.id])) ?? []), () => undefined)
    return () => { vigente = false }
  }, [lista, leyendo])
  return lista && obra ? recorrer(obras, obra) : undefined
}
