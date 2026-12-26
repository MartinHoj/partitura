import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { iniciarAspecto } from './aspecto'
import './estilo.css'
import { EN_LA_WEB } from './web'

async function conPuerta(app: ReactNode): Promise<ReactNode> {
  const [{ Puerta }, { recogerVuelta }] = await Promise.all([import('./Puerta'), import('./ingresoWeb')])
  return <Puerta vuelta={recogerVuelta()}>{app}</Puerta>
}

iniciarAspecto()
const app = EN_LA_WEB ? await conPuerta(<App />) : <App />
createRoot(document.getElementById('root')!).render(<StrictMode>{app}</StrictMode>)
