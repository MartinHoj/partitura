import { afterEach, expect, it, vi } from 'vitest'
import catalogo from '../public/libres.json?raw'
import { buscar, contarIdiomas, contarPorAutor, leerCatalogo, nombrarIdioma, OTROS, traer, type Catalogo, type Libre } from './catalogo'

const { origen, canciones } = JSON.parse(catalogo) as Catalogo
const titulos = (texto: string, mas = {}) => buscar(canciones, { texto, ...mas }).map((c) => c.titulo)
const corte = new AbortController().signal

afterEach(() => vi.unstubAllGlobals())

it('el catálogo está completo y siempre trae la misma versión de cada archivo', () => {
  expect(origen).toMatch(/^https:\/\/raw\.githubusercontent\.com\/OpenScore\/Lieder\/[0-9a-f]{40}\/scores\/$/)
  expect(canciones.length).toBeGreaterThan(1400)
  expect(new Set(canciones.map((c) => c.ruta)).size).toBe(canciones.length)
  for (const c of canciones) {
    expect(c.titulo && c.autor && c.orden && c.voces).toBeTruthy()
    expect(c.titulo).not.toMatch(/_|^\s|\s$/)
    expect(c.ruta).toMatch(/\/lc\d+\.mxl$/)
    expect(c.idiomas.map(nombrarIdioma)).not.toEqual(c.idiomas)
  }
})

it('quedan afuera las letras que siguen protegidas', () => {
  const letras = new Set(canciones.map((c) => c.letra))
  for (const l of ['Jean Cocteau', 'Bruce Blunt', 'Irene Zoepf']) expect(letras).not.toContain(l)
  expect(titulos('Kumm mit greger')).toEqual([])
})

it('no hay dos que se lean igual en la lista', () => {
  expect(new Set(canciones.map((c) => [c.titulo, c.autor, c.ciclo, c.voces].join('|'))).size).toBe(canciones.length)
})

it('busca varias palabras en cualquier orden, sin acentos, mayúsculas ni signos', () => {
  expect(titulos('forelle SCHUBERT')).toEqual(['Die Forelle, Op.32, D550d'])
  expect(titulos('faure apres un reve')).toEqual(['Après un rêve'])
  expect(titulos('op 48 dichterliebe')).toHaveLength(16)
  expect(titulos('nada que ver')).toEqual([])
})

it('encuentra por autor, ciclo, letra, idioma y voces', () => {
  expect(titulos('winterreise')).toHaveLength(24)
  expect(titulos('winterreise')[0]).toBe('Gute Nacht')
  expect(titulos('heine schumann').length).toBeGreaterThan(20)
  expect(titulos('italiano').length).toBeGreaterThan(5)
  expect(titulos('soprano tenor bajo').length).toBeGreaterThan(20)
})

it('primero van las que tienen lo buscado en el título', () => {
  const hallados = titulos('gute nacht')
  expect(hallados[0]).toBe('Gute Nacht')
  expect(hallados).toContain('Die gute Nacht')
  expect(titulos('brahms wiegenlied')).toEqual(['Wiegenlied', 'Geistliches Wiegenlied'])
})

it('filtra por autor, idioma y varias voces', () => {
  const brahms = buscar(canciones, { texto: '', autor: 'Johannes Brahms', varias: true })
  expect(brahms.length).toBeGreaterThan(0)
  expect(brahms.every((c) => c.autor === 'Johannes Brahms' && c.varias)).toBe(true)
  expect(buscar(canciones, { texto: '', idioma: 'es' }).every((c) => c.idiomas.includes('es'))).toBe(true)
  expect(buscar(canciones, { texto: '  ' })).toHaveLength(canciones.length)
})

it('cuenta por autor, ordenados por apellido, y por idioma, del que más tiene al que menos', () => {
  const autores = contarPorAutor(canciones)
  expect(autores[0]!.orden).toBe('Abbott, Jane Bingham')
  expect(autores.reduce((n, a) => n + a.cuantas, 0)).toBe(canciones.length)
  expect(contarIdiomas(canciones).slice(0, 3)).toEqual(['de', 'en', 'fr'])
})

const CANCION = { titulo: '¿Qué?', ruta: 'Holmès,_Augusta/_/Viens! #1/lc1.mxl' } as Libre

it('trae el archivo escribiendo bien la dirección y sin decir quién lo pide', async () => {
  const pedir = vi.fn(async (_u: string, _o: RequestInit) => new Response('zip'))
  vi.stubGlobal('fetch', pedir)
  const archivo = await traer('https://x/', CANCION, corte)
  expect(await archivo.text()).toBe('zip')
  expect(archivo.name).toBe('¿Qué?.mxl')
  expect(pedir).toHaveBeenCalledWith('https://x/Holm%C3%A8s%2C_Augusta/_/Viens!%20%231/lc1.mxl', { signal: corte, credentials: 'omit', referrerPolicy: 'no-referrer' })
})

it('explica por qué no pudo traerlo', async () => {
  vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch') })
  await expect(traer('https://x/', CANCION, corte)).rejects.toThrow('Fijate si hay internet')
  vi.stubGlobal('fetch', async () => new Response('', { status: 404 }))
  await expect(traer('https://x/', CANCION, corte)).rejects.toThrow('Probá de nuevo más tarde')
})

it('si el catálogo no se pudo leer, lo vuelve a intentar', async () => {
  vi.stubGlobal('fetch', async () => new Response('', { status: 500 }))
  await expect(leerCatalogo()).rejects.toThrow()
  vi.stubGlobal('fetch', async () => Response.json({ origen, canciones: [] }))
  expect(await leerCatalogo()).toEqual({ origen, canciones: [] })
})

it('los otros catálogos se abren con lo que se estaba buscando', () => {
  expect(OTROS.map((o) => o.buscarEn('año & fe'))).toEqual([
    'https://www.cpdl.org/wiki/index.php?search=a%C3%B1o%20%26%20fe', 'https://www.google.com/search?q=site%3Aimslp.org%20a%C3%B1o%20%26%20fe',
  ])
  expect(OTROS.map((o) => o.buscarEn(''))).toEqual(['https://www.cpdl.org/wiki/index.php', 'https://imslp.org/wiki/Main_Page'])
})
