// La dirección principal está en español. Quien usa otro idioma pasa a la página en inglés antes de ver nada.
// Se respeta lo que se haya elegido con el botón, y a los buscadores se les muestra cada página como es.
{
  const leer = () => { try { return localStorage.getItem('idioma') } catch { return null } }
  const delNavegador = () => (navigator.languages ?? [navigator.language]).map((l) => l.slice(0, 2)).find((l) => l === 'es' || l === 'en') ?? 'en'
  const raiz = document.documentElement.lang === 'es'
  if (raiz && !/bot|crawl|spider/i.test(navigator.userAgent) && (leer() ?? delNavegador()) === 'en') location.replace(`en/${location.hash}`)
  document.addEventListener('click', ({ target }) => {
    const idioma = target.closest?.('[data-idioma]')?.dataset.idioma
    if (idioma) try { localStorage.setItem('idioma', idioma) } catch {}
  })
}
