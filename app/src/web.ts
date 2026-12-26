/** La versión para el navegador se arma aparte y pide ingresar para abrirla. En la de Android nada de esto entra. */
export const EN_LA_WEB = import.meta.env.MODE === 'web'

export interface Ingreso {
  /** Quién es, sin su correo. */
  cuenta: string
  /** Permiso propio de este navegador. No es la clave de Google. */
  llave: string
}

const GUARDADO = 'ingreso'

export const leerIngreso = (): Ingreso | undefined => (EN_LA_WEB && JSON.parse(localStorage.getItem(GUARDADO) ?? 'null')) || undefined

export function guardarIngreso(ingreso: Ingreso | undefined) {
  if (ingreso) localStorage.setItem(GUARDADO, JSON.stringify(ingreso))
  else localStorage.removeItem(GUARDADO)
}

/** Un navegador puede ser de varias personas: cada cuenta tiene su propia biblioteca. */
export function nombreDeBase(): string {
  const cuenta = leerIngreso()?.cuenta
  return cuenta ? `partitura-${cuenta}` : 'partitura'
}

/** iPhone y iPad. Un iPad se presenta como una Mac, pero con pantalla táctil. */
export const enIPhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
/** Se abrió desde su ícono, no desde una pestaña. */
export const desdeElInicio = () => matchMedia('(display-mode: standalone)').matches || !!(navigator as { standalone?: boolean }).standalone
