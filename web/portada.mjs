// Graba la primera frase de la Oda a la alegría con Verovio, en do y un tono más arriba, y las junta en un solo dibujo.
// Cada figura lleva cuánto se corre al subir (--x, --y): en la página, cambiar de tono es agregar una clase.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const FRASE = '1-4'
const numeros = (texto) => texto.match(/-?[\d.]+/g).map(Number)

export async function grabarPortada(app) {
  const pedir = createRequire(join(app, 'package.json'))
  const { JSDOM } = pedir('jsdom')
  const crear = (await import(pathToFileURL(pedir.resolve('verovio/wasm')))).default
  const { VerovioToolkit } = await import(pathToFileURL(pedir.resolve('verovio/esm')))
  const verovio = new VerovioToolkit(await crear())
  const { document } = new JSDOM('', { contentType: 'text/html' }).window

  // Solo la voz, sin nombre: el piano no entra en un renglón.
  const xml = readFileSync(join(app, 'public/ejemplos/himno-a-la-alegria.musicxml'), 'utf8')
    .replace(/<score-part id="P2">.*?<\/score-part>/s, '').replace(/<part id="P2">.*?<\/part>/s, '').replace('>Voz<', '><')
  const voz = [...xml.matchAll(/<note>.*?<\/note>/gs)].map(([n]) => ({
    altura: 12 * (Number(n.match(/<octave>(\d)/)[1]) + 1) + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[n.match(/<step>(\w)/)[1]],
    dura: Number(n.match(/<duration>(\d+)/)[1]) / 2,
  }))

  function grabar(ancho, transpose) {
    verovio.setOptions({
      scale: 100, pageWidth: ancho, pageHeight: 60000, adjustPageHeight: true, pageMarginTop: 0, pageMarginBottom: 0, pageMarginLeft: 0, pageMarginRight: 0,
      breaks: 'auto', header: 'none', footer: 'none', lyricSize: 4.8, minLastJustification: 0, xmlIdSeed: 1, svgViewBox: true, svgRemoveXlink: true, transpose,
    })
    verovio.select({ measureRange: FRASE })
    verovio.loadData(xml)
    const caja = document.createElement('div')
    caja.innerHTML = verovio.renderToSVG(1)
    return caja.querySelector('svg')
  }

  const lugar = (nota) => numeros(nota.querySelector('.notehead use').getAttribute('transform'))
  const barra = (compas) => numeros(compas.querySelector('.barLine path').getAttribute('d'))[0]
  const texto = (e) => numeros(e.querySelector('text').getAttribute('x'))[0]
  const mover = (e, x, y = 0, clase = 'm') => {
    e.classList.add(clase)
    e.setAttribute('style', `--x:${Math.round(x)}px;--y:${Math.round(y)}px`)
  }
  const nuevo = (nombre, atributos) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', nombre)
    for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v)
    return e
  }

  function juntar(ancho) {
    const abajo = grabar(ancho, ''), arriba = grabar(ancho, 'M2')
    const de = (s, que) => [...s.querySelectorAll(que)]
    const compases = [de(abajo, '.measure'), de(arriba, '.measure')]
    const notas = [de(abajo, '.note'), de(arriba, '.note')]
    const pagina = abajo.querySelector('.system').parentElement
    const fondo = nuevo('g', { class: 'fondo' }), marcas = nuevo('g', { class: 'marcas' })
    const techos = new Map(compases.flat().map((c) => [c, numeros(c.querySelector('.staff > path').getAttribute('d'))[1]]))
    const alto = (compas) => techos.get(compas)
    const salto = compases[0].map((c, i) => alto(c) - alto(compases[1][i]))

    // Las líneas del pentagrama siguen de lado a lado de la pantalla.
    const vistos = new Set()
    compases[0].forEach((c) => {
      const lineas = [...c.querySelectorAll('.staff > path')]
      if (!vistos.has(alto(c))) for (const l of lineas) fondo.append(nuevo('path', { class: 'linea', d: `M-40000 ${numeros(l.getAttribute('d'))[1]}H60000` }))
      vistos.add(alto(c))
      lineas.forEach((l) => l.remove())
    })

    let pulso = 0
    const cuando = []
    notas[0].forEach((n, i) => {
      const compas = compases[0].indexOf(n.closest('.measure'))
      const [x, y] = lugar(n), [x2, y2] = lugar(notas[1][i])
      const figura = nuevo('g', { class: 'figura' })
      figura.append(...[...n.children].filter((h) => !h.classList.contains('verse')))
      n.prepend(figura)
      mover(figura, x2 - x, y2 - y + salto[compas])
      const silaba = n.querySelector('.verse')
      if (silaba) mover(silaba, texto(notas[1][i]) - texto(n))
      n.dataset.t = pulso
      n.dataset.n = voz[i].altura
      n.dataset.d = voz[i].dura
      n.style.setProperty('--i', i)
      cuando.push(pulso)
      pulso += voz[i].dura
    })

    // El compás que suena, en cada tono. El primero del renglón empieza después de la clave.
    compases.forEach((lista, tono) => lista.forEach((c, i) => {
      const anterior = lista[i - 1]
      const desde = anterior && alto(anterior) === alto(c) ? barra(anterior) : lugar(c.querySelector('.note'))[0] - 260
      fondo.append(nuevo('rect', { class: `compas ${tono ? 're' : 'do'}`, 'data-c': i, x: desde, y: alto(compases[0][i]) - 620, width: barra(c) - desde, height: 2250, rx: 90 }))
    }))

    compases[0].forEach((c, i) => {
      const otro = compases[1][i]
      mover(c.querySelector('.barLine'), barra(otro) - barra(c))
      const cifra = c.querySelector('.meterSig')
      if (cifra) mover(cifra, numeros(otro.querySelector('.meterSig use').getAttribute('transform'))[0] - numeros(cifra.querySelector('use').getAttribute('transform'))[0])
      c.querySelectorAll('.ledgerLines').forEach((l) => l.classList.add('solo-do'))
      const armadura = otro.querySelector('.keySig')
      if (armadura?.children.length) {
        const g = nuevo('g', { transform: `translate(0 ${salto[i]})` })
        armadura.setAttribute('class', 'solo-re')
        g.append(armadura)
        c.append(g)
      }
      const acordes = [[...c.querySelectorAll('.harm')], [...otro.querySelectorAll('.harm')]]
      acordes[0].forEach((a, k) => {
        const b = acordes[1][k], dx = texto(b) - texto(a)
        mover(a, dx, 0, 'm')
        a.classList.add('solo-do')
        b.setAttribute('class', 'harm solo-re')
        const g = nuevo('g', { transform: `translate(0 ${salto[i]})` })
        mover(b, -dx, 0, 'r')
        g.append(b)
        c.append(g)
      })
    })

    // Tres marcas a mano: resaltar "schöner", respirar antes de "Tochter" y un círculo en "ly-si". Siguen a las notas.
    const corrida = (i) => notas[0][i].querySelector('.figura').getAttribute('style')
    const suyo = (i) => compases[0].indexOf(notas[0][i].closest('.measure'))
    const pie = numeros(notas[0][2].querySelector('text').getAttribute('y'))[0]
    marcas.append(nuevo('path', { class: 'resalta m', pathLength: 1, d: `M${texto(notas[0][2]) - 60} ${pie - 130}L${texto(notas[0][3]) + 640} ${pie - 150}`, style: notas[0][2].querySelector('.verse').getAttribute('style') }))
    const aire = barra(compases[0][1]) - 150, techo = alto(compases[0][1])
    marcas.append(nuevo('path', { class: 'respira m', d: `M${aire} ${techo - 440}c90-60 210 0 195 130c-15 130-105 220-215 275c70-80 105-140 108-205c-110 30-165-130-88-200z`, style: compases[0][1].querySelector('.barLine').getAttribute('style') }))
    const [a, b] = [lugar(notas[0][12]), lugar(notas[0][13])]
    const cx = (a[0] + b[0]) / 2 + 150, cy = Math.min(a[1], b[1]) - 210, rx = (b[0] - a[0]) / 2 + 330, ry = 540
    marcas.append(nuevo('path', {
      class: 'rodea m', pathLength: 1, style: corrida(12), 'data-c': suyo(12),
      d: `M${cx - rx * 0.62} ${cy - ry * 0.86}C${cx + rx * 0.1} ${cy - ry * 1.24} ${cx + rx * 1.06} ${cy - ry * 0.86} ${cx + rx} ${cy + ry * 0.06}C${cx + rx * 0.94} ${cy + ry * 0.96} ${cx - rx * 0.2} ${cy + ry * 1.12} ${cx - rx * 0.78} ${cy + ry * 0.72}C${cx - rx * 1.3} ${cy + ry * 0.3} ${cx - rx * 1.06} ${cy - ry * 0.72} ${cx - rx * 0.3} ${cy - ry * 1.02}`,
    }))
    fondo.append(marcas.firstChild)
    pagina.prepend(fondo)
    pagina.append(marcas)

    // Los dibujos de los signos, una vez cada uno.
    const signos = new Map()
    for (const s of [abajo, arriba]) for (const p of de(s, 'defs > *')) signos.set(p.id.split('-')[0], p)
    const nombre = (cual) => `s${ancho}-${cual}`
    const defs = nuevo('defs', {})
    for (const [cual, p] of signos) { p.id = nombre(cual); defs.append(p) }
    for (const u of de(abajo, 'use')) u.setAttribute('href', `#${nombre(u.getAttribute('href').slice(1).split('-')[0])}`)
    abajo.querySelector('defs').replaceWith(defs)
    const usados = new Set(de(abajo, 'use').map((u) => u.getAttribute('href').slice(1)))
    for (const p of [...defs.children]) if (!usados.has(p.id)) p.remove()

    for (const e of de(abajo, '*')) if (e.id && e.parentElement !== defs) e.removeAttribute('id')
    for (const e of [abajo, ...de(abajo, 'svg')]) for (const que of ['id', 'xmlns:xlink', 'version', 'color', 'overflow']) e.removeAttribute(que)
    abajo.querySelector('desc').remove()
    de(abajo, '.mNum').forEach((e) => e.remove())
    for (const i of [2, 3]) notas[0][i].querySelector('.verse').classList.add('resaltada')
    return abajo.outerHTML.replace(/>\s+</g, '><').replace(/\s*\n\s*/g, '')
  }

  return { ancha: juntar(1780), angosta: juntar(860) }
}
