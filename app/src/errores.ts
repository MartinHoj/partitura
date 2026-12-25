/** Lo que se le muestra a la persona cuando algo falla. */
export function explicar(e: unknown): string {
  if (e instanceof DOMException && e.name === 'QuotaExceededError') return 'No queda espacio en la tablet.'
  return e instanceof Error ? e.message : String(e)
}
