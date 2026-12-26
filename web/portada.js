// Al pie, las dos claves se unen en el logo. Empieza cuando se lo ve, no antes.
{
  const firma = document.getElementById('firma')
  const { src } = firma
  firma.removeAttribute('src')
  new IntersectionObserver(([e], ojo) => {
    if (!e.isIntersecting) return
    firma.src = src
    ojo.disconnect()
  }, { threshold: 0.7 }).observe(firma)
}

// La partitura de la portada hace lo que dice el título: se lee, se marca y cambia de tono. Con el botón, además suena.
{
  const atril = document.getElementById('atril')
  const oir = document.getElementById('oir'), mover = document.getElementById('mover')
  const calmo = matchMedia('(prefers-reduced-motion: reduce)')
  const PULSO = 0.56
  const dibujos = [...atril.querySelectorAll('.musica')].map((m) => ({ notas: [...m.querySelectorAll('.note')], compases: [...m.querySelectorAll('.compas')] }))
  const notas = dibujos[0].notas.map(({ dataset: d }) => ({ t: d.t * PULSO, dura: d.d * PULSO, altura: +d.n }))
  const fin = notas.at(-1).t + notas.at(-1).dura
  /** Las del bajo, una por acorde: do y sol, dos por compás. */
  const BAJO = [48, 43, 43, 43, 48, 43, 48, 43]

  /** Cada pasada tiene la suya. Al empezar otra o al parar, la anterior deja de seguir. */
  let vuelta = 0, quieta = calmo.matches, aLaVista = true, audio, voces

  const espera = (segundos) => new Promise((listo) => setTimeout(listo, segundos * 1000))
  const paso = (cual) => document.querySelectorAll('[data-paso]').forEach((e) => e.classList.toggle('va', e.dataset.paso === cual))
  const boton = (b, activo) => {
    b.classList.toggle('activo', activo)
    const letrero = b.querySelector('span')
    b.dataset.no ??= letrero ? letrero.textContent : b.getAttribute('aria-label')
    const texto = activo ? b.dataset.si : b.dataset.no
    if (letrero) letrero.textContent = texto
    else b.setAttribute('aria-label', texto)
  }

  /** Enciende las notas a medida que pasan. El reloj es el del sonido, si suena. */
  function leer(reloj, sigue) {
    return new Promise((listo) => {
      const cuadro = () => {
        const t = reloj()
        if (!sigue() || t > fin) {
          for (const { notas, compases } of dibujos) [...notas, ...compases].forEach((e) => e.classList.remove('ahora', 'va'))
          return listo()
        }
        const cual = notas.findLastIndex((n) => t >= n.t)
        for (const d of dibujos) {
          d.notas.forEach((n, i) => { n.classList.toggle('ya', i <= cual); n.classList.toggle('ahora', i === cual) })
          const compas = Math.floor(Math.max(0, t) / PULSO / 4)
          d.compases.forEach((c) => c.classList.toggle('va', +c.dataset.c === compas))
        }
        requestAnimationFrame(cuadro)
      }
      cuadro()
    })
  }
  const apagar = () => dibujos.forEach((d) => d.notas.forEach((n) => n.classList.remove('ya')))

  async function pasada(suena, mia) {
    const sigue = () => mia === vuelta
    atril.classList.remove('marcado', 'alto')
    atril.classList.add('viva')
    apagar()
    paso('lee')
    await espera(suena ? 0.3 : 1.1)
    if (!sigue()) return
    await leer(suena ? tocar(0) : desde(performance.now()), sigue)
    if (!sigue()) return
    paso('marca')
    atril.classList.add('marcado')
    await espera(3.4)
    if (!sigue()) return
    paso('tono')
    atril.classList.add('alto')
    await espera(suena ? 1.6 : 4)
    if (!sigue()) return
    if (suena) {
      apagar()
      await leer(tocar(2), sigue)
      if (!sigue()) return
    }
    return true
  }
  const desde = (inicio) => () => (performance.now() - inicio) / 1000

  async function andar(suena) {
    const mia = ++vuelta
    while (await pasada(suena, mia)) if (suena) return parar()
  }

  /** Queda la frase entera, con sus marcas. */
  function parar() {
    const mia = ++vuelta
    voces?.disconnect()
    boton(oir, false)
    atril.classList.remove('viva', 'alto')
    atril.classList.add('marcado')
    paso()
    if (!quieta && aLaVista) espera(2).then(() => mia === vuelta && andar())
  }

  /** El mismo piano de la app: una grabación cada tres semitonos. Se baja recién al tocar el botón. */
  const grabadas = new Map()
  const cercana = (altura) => Math.round(altura / 3) * 3
  async function bajar(altura) {
    const datos = await (await fetch(`${atril.dataset.piano}${altura}.m4a`)).arrayBuffer()
    const sonido = await audio.decodeAudioData(datos)
    const muestras = sonido.getChannelData(0)
    let pico = 0
    for (const x of muestras) pico = Math.max(pico, Math.abs(x))
    grabadas.set(altura, { sonido, antes: Math.max(0, muestras.findIndex((x) => Math.abs(x) > pico * 0.01)) / sonido.sampleRate })
  }
  function nota(altura, cuando, dura, fuerza) {
    const base = cercana(altura), { sonido, antes } = grabadas.get(base)
    const fuente = new AudioBufferSourceNode(audio, { buffer: sonido, playbackRate: 2 ** ((altura - base) / 12) })
    const volumen = new GainNode(audio, { gain: fuerza })
    volumen.gain.setValueAtTime(fuerza, cuando + dura)
    volumen.gain.exponentialRampToValueAtTime(0.001, cuando + dura + 0.35)
    fuente.connect(volumen).connect(voces)
    fuente.start(cuando, antes)
    fuente.stop(cuando + dura + 0.4)
  }
  function tocar(sube) {
    const inicio = audio.currentTime + 0.12
    for (const n of notas) nota(n.altura + sube, inicio + n.t, n.dura, 0.9)
    BAJO.forEach((altura, i) => nota(altura + sube, inicio + i * 2 * PULSO, 2 * PULSO, 0.5))
    return () => audio.currentTime - inicio
  }

  oir.addEventListener('click', async () => {
    if (oir.classList.contains('activo')) return parar()
    const mia = ++vuelta
    boton(oir, true)
    try {
      audio ??= new AudioContext()
      await audio.resume()
      const faltan = new Set([...notas.map((n) => n.altura), ...BAJO].flatMap((a) => [cercana(a), cercana(a + 2)]))
      await Promise.all([...faltan].filter((a) => !grabadas.has(a)).map(bajar))
      if (mia !== vuelta) return
      voces = new GainNode(audio)
      voces.connect(audio.destination)
      andar(true)
    } catch {
      parar()
    }
  })
  mover.addEventListener('click', () => {
    quieta = !quieta
    boton(mover, quieta)
    parar()
  })
  const mirar = () => {
    if (oir.classList.contains('activo')) return
    if (!aLaVista || document.hidden) vuelta++
    else if (!quieta) andar()
  }
  document.addEventListener('visibilitychange', mirar)
  new IntersectionObserver(([e]) => { if (aLaVista !== e.isIntersecting) { aLaVista = e.isIntersecting; mirar() } }).observe(atril)

  oir.hidden = mover.hidden = false
  boton(mover, quieta)
  if (!quieta) { atril.classList.add('entra'); andar() }
}
