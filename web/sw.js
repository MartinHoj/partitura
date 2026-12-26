// Guarda la app en el dispositivo para abrirla sin internet. web/armar.mjs completa la lista.
// No usa skipWaiting: una versión nueva entra al volver a abrir la app, nunca en medio de una obra.
const ARCHIVOS = {/* ruta: huella */}
const CAJA = 'partitura'
const RAIZ = self.registration.scope

const pedido = (ruta) => new URL(ruta === 'index.html' ? './' : ruta, RAIZ).href
/** Cada archivo se guarda con su huella: dos versiones conviven y solo se baja lo que cambió. */
const clave = (ruta) => new URL(`${ruta}?h=${ARCHIVOS[ruta]}`, RAIZ).href

async function huella(datos) {
  const resumen = new Uint8Array(await crypto.subtle.digest('SHA-256', datos))
  return [...resumen.subarray(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function guardar() {
  const caja = await caches.open(CAJA)
  const tengo = new Set((await caja.keys()).map((p) => p.url))
  const faltan = Object.keys(ARCHIVOS).filter((ruta) => !tengo.has(clave(ruta)))
  // Si se corta, lo que ya se bajó queda: la próxima vez sigue desde ahí.
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let ruta; (ruta = faltan.shift());) {
      const r = await fetch(pedido(ruta), ruta.startsWith('assets/') ? {} : { cache: 'no-cache' })
      // Si se está publicando otra versión, puede llegar un archivo que no es de esta.
      if (!r.ok || await huella(await r.clone().arrayBuffer()) !== ARCHIVOS[ruta]) throw new Error(`No se pudo guardar ${ruta}`)
      await caja.put(clave(ruta), r)
    }
  }))
}

async function limpiar() {
  const caja = await caches.open(CAJA)
  const van = new Set(Object.keys(ARCHIVOS).map(clave))
  await Promise.all((await caja.keys()).filter((p) => !van.has(p.url)).map((p) => caja.delete(p)))
  await self.clients.claim()
}

self.addEventListener('install', (e) => e.waitUntil(guardar()))
self.addEventListener('activate', (e) => e.waitUntil(limpiar()))
self.addEventListener('fetch', (e) => {
  const { method, mode, url } = e.request
  if (method !== 'GET' || !url.startsWith(RAIZ)) return
  const ruta = mode === 'navigate' ? 'index.html' : decodeURI(new URL(url).pathname.slice(new URL(RAIZ).pathname.length))
  if (!(ruta in ARCHIVOS)) return
  e.respondWith(caches.match(clave(ruta), { cacheName: CAJA, ignoreVary: true }).then((r) => r ?? fetch(e.request)))
})
