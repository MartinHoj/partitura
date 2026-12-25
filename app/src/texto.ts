/** Para buscar sin que importen las mayúsculas ni los acentos. */
export const simplificar = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** 2027-04-18 → 18 de abril. El año se dice solo si no es este. */
export function nombrarFecha(fecha: string, hoy: string): string {
  const [a, m, d] = fecha.split('-').map(Number) as [number, number, number]
  return new Date(a, m - 1, d).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: fecha.slice(0, 4) === hoy.slice(0, 4) ? undefined : 'numeric' })
}

/** Un título como nombre de archivo, sin lo que Android no acepta. */
export const limpiarNombre = (titulo: string) =>
  titulo.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100).replace(/[. ]+$/, '') || 'Partitura'
