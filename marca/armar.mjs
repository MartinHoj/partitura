// El logo animado: las dos claves salen de sus pentagramas y se unen en el corazón. Se arma con el mismo dibujo que usa la app.
// node marca/armar.mjs
import { readFileSync, writeFileSync } from 'node:fs'

const aqui = (n) => new URL(n, import.meta.url)
const dibujo = readFileSync(aqui('../app/src/corazon.svg'), 'utf8')
const trozo = (r) => { const m = r.exec(dibujo); if (!m) throw new Error(`Falta ${r} en corazon.svg`); return m[0] }

// En el logo las claves están inclinadas. Derechas, cada una calza en su pentagrama:
// la espiral abraza la línea del sol, y los puntos quedan a los lados de la línea del fa.
const GIRO = 19, ESPACIO = 7.4, TAMANO = 1.3
const CENTRO = [52.3, 53.9]
const CLAVES = {
  sol: { eje: [40.5, 43], espacio: 11.5, en: [56, 60 + ESPACIO], puntos: ['b1'] },
  fa: { eje: [87.8, 27.4], espacio: 14.2, en: [71, 140 - ESPACIO], puntos: ['b2', 'b3', 'b4'] },
}
const lineas = [60, 140].flatMap((y) => [-2, -1, 0, 1, 2].map((n) => y + n * ESPACIO))
const n = (x) => +x.toFixed(2)

// El palo de la clave de sol cruza el resto del trazo. Para dibujarla se parte en dos en la curva de abajo:
// así, al descubrir una mitad no asoman pedazos de la otra. El borde va por un lado, da vuelta en la punta y vuelve por el otro.
const PUNTA = 5
function mitades(borde) {
  const inicio = /^M([^C]+)/.exec(borde)[1]
  const curvas = borde.match(/C[^CZ]+/g)
  const vertices = [inicio, ...curvas.slice(0, -1).map((c) => c.trim().split(' ').at(-1))]
  const largo = (vertices.length - 2 * PUNTA) / 2
  const alto = (i) => +vertices[i].split(',')[1]
  const abajo = [...Array(largo).keys()].reduce((a, i) => (alto(i) > alto(a) ? i : a))
  const vuelta = (i) => 2 * largo + PUNTA - 1 - i
  const primera = `M${inicio}${curvas.slice(0, abajo + 1).join('')}L${vertices[vuelta(abajo + 1)]}${curvas.slice(vuelta(abajo + 1)).join('')}Z`
  const segunda = `M${vertices[abajo]}${curvas.slice(abajo, vuelta(abajo)).join('')}Z`
  return { partes: [primera, segunda], corte: vertices[abajo].split(',').map(Number) }
}
const tramos = (nombre) => trozo(new RegExp(`<mask id="linea-${nombre}"[\\s\\S]*?</mask>`)).match(/<path[^>]*>/g)
  .map((t) => t.replace(/stroke-width="([\d.]+)"/, (_, g) => `stroke-width="${n(g * 1.5)}"`))
const mascara = (id, cuales) => `<mask id="${id}" class="linea ${id.slice(0, 3).replace('fa-', 'fa')}" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100" fill="none" stroke="#fff">${cuales.join('')}</mask>`
const { partes, corte } = mitades(/<path class="clave sol" d="([^"]*)"/.exec(dibujo)[1])
const delSol = tramos('sol')
const donde = (t) => /d="M([\d.]+),([\d.]+)/.exec(t).slice(1).map(Number)
const cual = delSol.map((t) => Math.hypot(...donde(t).map((c, i) => c - corte[i]))).reduce((a, d, i, todas) => (d < todas[a] ? i : a), 0)
const pluma = {
  sol: partes.map((d, i) => `<path class="pluma" mask="url(#sol-${i + 1})" d="${d}"/>`).join('\n'),
  fa: trozo(/<path class="clave fa"[^>]*>/).replace('class="clave fa"', 'class="pluma" mask="url(#fa-1)"'),
}
const mascaras = [mascara('sol-1', delSol.slice(0, cual + 2)), mascara('sol-2', delSol.slice(Math.max(0, cual - 1))), mascara('fa-1', tramos('fa'))].join('\n')

const clave = (nombre) => {
  const { eje, espacio, en, puntos } = CLAVES[nombre]
  const [x, y] = eje.map((c, i) => n((en[i] - 100) / TAMANO + CENTRO[i] - c))
  const escala = n(ESPACIO / espacio / TAMANO)
  const origen = `transform-origin:${eje.map((c) => c + 'px').join(' ')}`
  return `<g class="corre ${nombre}" style="--x:${x}px"><g class="sube ${nombre}" style="--y:${y}px"><g class="rueda ${nombre}" style="${origen}"><g class="vuelca ${nombre}" style="${origen}"><g class="gira" style="--e:${escala};${origen}">
${pluma[nombre]}
${trozo(new RegExp(`<path class="clave ${nombre}"[^>]*>`))}
${puntos.map((p) => trozo(new RegExp(`<circle class="punto ${p}"[^>]*>`))).join('\n')}
</g></g>${nombre === 'sol' ? '<path class="canto" d="M40.5,27.2V69.7"/>' : ''}</g></g></g>`
}

const armar = (tinta) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" color="${tinta}" fill="currentColor" role="img" aria-label="Partitura">
<style>
.linea-p { stroke: currentColor; stroke-width: .7; stroke-dasharray: 1; animation: traza .6s calc(var(--n) * 45ms) cubic-bezier(.4, 0, .2, 1) both, suelta .5s calc(1.95s + var(--n) * 25ms) cubic-bezier(.5, 0, .8, .4) forwards; }
/* Al terminar de dibujarse, cada clave pasa a ser la del logo, entera. */
.clave { animation: asoma-ya 1ms 1.8s both; }
.pluma { animation: asoma-ya 1ms 1.8s reverse both; }
.linea { --desde: .45s; --dura: 1s; }
.linea.fa { --desde: 1s; --dura: .55s; }
.linea > path { stroke-dasharray: 1 2; animation: dibuja calc(var(--d) * var(--dura)) calc(var(--desde) + var(--i) * var(--dura)) linear both; }
.punto { transform-box: fill-box; transform-origin: center; animation: asoma .22s .4s cubic-bezier(.3, 1.6, .6, 1) both; }
.b2 { animation-delay: .95s; }
.b3 { animation-delay: 1.5s; }
.b4 { animation-delay: 1.6s; }
/* La de fa sale por la derecha, para no cruzarse con la de sol, y encastra desde el costado. */
.corre, .sube, .gira { animation: 1.2s 1.95s both; }
.corre { animation-name: corre; animation-timing-function: cubic-bezier(.5, 0, .2, 1); }
.sube { animation-name: sube; animation-timing-function: cubic-bezier(.5, 0, .2, 1); }
.gira { animation-name: gira; animation-timing-function: cubic-bezier(.5, -.3, .25, 1); }
.corre.fa { animation-name: rodea; animation-timing-function: linear; }
.sube.fa { animation-timing-function: cubic-bezier(.62, 0, .3, 1); }
/* En el logo la clave de sol está cabeza abajo y espejada. Empieza al derecho, como se escribe: gira sobre su palo y da media vuelta en el camino.
   De perfil no tendría grosor y parpadearía; en ese momento se ve el canto. */
.vuelca.sol { animation: vuelca .5s 1.9s cubic-bezier(.37, 0, .63, 1) both; }
.rueda.sol { animation: rueda 1.1s 1.95s cubic-bezier(.45, 0, .3, 1) both; }
.canto { stroke: currentColor; stroke-width: .8; stroke-linecap: round; opacity: 0; animation: canto .5s 1.9s linear; }
.late { transform-origin: 100px 104px; animation: late 1s 3.08s both; }
@keyframes traza { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
@keyframes suelta { to { stroke-dashoffset: -1; } }
@keyframes dibuja { from { stroke-dashoffset: 1.01; } to { stroke-dashoffset: 0; } }
@keyframes asoma-ya { from { visibility: hidden; } to { visibility: visible; } }
@keyframes asoma { from { transform: scale(0); } }
@keyframes corre { from { transform: translateX(var(--x)); } }
@keyframes rodea { from { transform: translateX(var(--x)); animation-timing-function: cubic-bezier(.4, 0, .4, 1); } 55% { transform: translateX(20px); animation-timing-function: cubic-bezier(.45, 0, .25, 1); } to { transform: none; } }
@keyframes vuelca { from { transform: scaleX(-1); } }
@keyframes rueda { from { transform: rotate(180deg); } }
@keyframes canto { 0%, 37% { opacity: 0; } 45%, 55% { opacity: 1; } 63%, 100% { opacity: 0; } }
@keyframes sube { from { transform: translateY(var(--y)); } }
@keyframes gira { from { transform: rotate(${GIRO}deg) scale(var(--e)); } }
@keyframes late { 0%, 100% { transform: none; } 16% { transform: scale(1.09); } 34% { transform: scale(.99); } 50% { transform: scale(1.05); } 72% { transform: scale(1); } }
@media (prefers-reduced-motion: reduce) { * { animation: none !important; } .linea-p { display: none; } }
</style>
${mascaras}
<path class="linea-p" pathLength="1" style="--n:0" d="M22,${n(lineas[0] - .35)}V${n(lineas.at(-1) + .35)}"/>
${lineas.map((y, i) => `<path class="linea-p" pathLength="1" style="--n:${i}" d="M22,${n(y)}H178"/>`).join('')}
<g class="late"><g transform="translate(100 100) scale(${TAMANO}) translate(${-CENTRO[0]} ${-CENTRO[1]})">
${clave('sol')}
${clave('fa')}
</g></g>
</svg>
`
writeFileSync(aqui('logo-animado.svg'), armar('#171614'))
writeFileSync(aqui('logo-animado-claro.svg'), armar('#f6efdf'))
