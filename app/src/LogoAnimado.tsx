import { useLayoutEffect, useRef } from 'react'
import dibujo from '../../marca/logo-animado.svg?raw'

/** Con el color del tema, y sin el margen que trae el archivo. */
const logo = dibujo.replace(/ color="[^"]*"/, '').replace('viewBox="0 0 200 200"', 'viewBox="14 26 172 144"')

/** Las dos claves se escriben en su pentagrama y se unen en el corazón, una sola vez. Va aparte del resto de la página: trae sus propios estilos. */
export function LogoAnimado() {
  const lugar = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const aparte = lugar.current!.shadowRoot ?? lugar.current!.attachShadow({ mode: 'open' })
    aparte.innerHTML = logo
  }, [])
  return <div className="logoAnimado" ref={lugar} aria-hidden="true" />
}
