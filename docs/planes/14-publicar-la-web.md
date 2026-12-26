# 14. Publicar la web

**Publicada en [mipartitura.vercel.app](https://mipartitura.vercel.app) el 26 de diciembre de 2026.** Google ya acepta esa dirección. Falta probar un ingreso real y una conversión desde la web, y la descarga para Android, que espera una firma propia.

**Tamaño:** mediano a grande · **Depende de:** el plan 9 (compartir) y una firma propia para el instalador

## Qué cambia para el cantante

Una sola dirección con tres cosas:

1. **La página de entrada**, abierta a todos: qué hace la app, con capturas, y dos botones.
2. **Descargar para Android:** el instalador.
3. **Entrar:** la app completa en el navegador, para iPhone, iPad, computadora o Android. Pide una cuenta de Google autorizada.

Quien entra tiene las mismas funciones que en la tablet, también convertir y la copia en línea. Con la copia activada, ve las mismas obras en los dos lados.

## Cómo funciona

- **La página de entrada** está en `web/` y es liviana: quien solo mira no baja la app. Está en español y en inglés, según el idioma del navegador, y los textos están en `web/textos/`. La app sigue en español.
- **La partitura de la portada** la graba el motor de la app al armar la web (`web/portada.mjs`). `web/portada.js` la anima.
- **La app** está en `/app/` y se abre recién después de ingresar. El servidor comprueba el correo contra la lista y da una llave que dura 90 días y se renueva sola. Cada vez que se abre con internet, pregunta si el permiso sigue. Con una obra abierta no interrumpe.
- **El ingreso va a Google y vuelve a la misma página.** El de Android abre otra ventana, y desde el ícono de inicio de un iPhone esa ventana no puede responder. Si hace falta ingresar para convertir, la conversión sigue sola al volver.
- **Cada cuenta tiene su biblioteca.** Dos personas pueden usar el mismo navegador. Al salir, las obras quedan guardadas para cuando esa cuenta vuelva.
- **Anda sin internet.** La primera visita guarda la app, unos 8 MB. Una versión nueva entra recién al volver a abrirla, y si una publicación queda a medias, sigue la que estaba. Las letras orientales de algunos PDF son lo único que no se guarda.
- **En iPhone pide agregarla al inicio antes de cargar obras.** Safari [borra lo que guarda una página](https://webkit.org/tracking-prevention/) si pasa siete días de uso sin que se la abra. Las del inicio quedan afuera de esa regla, pero no comparten lo guardado con Safari.
- **En un teléfono** los botones van más juntos, y una obra nueva empieza con la música más chica. La tablet no cambia.
- **Compartir e imprimir en iPhone** usan el panel del teléfono. En los demás navegadores, el archivo se descarga.
- La app de Android no lleva nada de esto: `pnpm web` arma una versión aparte.

## Qué protege el ingreso

- Convertir y la copia en línea los comprueba el servidor: sin permiso no se pueden usar.
- El resto pasa en el dispositivo y el código es público. El ingreso ordena quién usa esta web, pero no impide que alguien arme la suya.
- La app descargada sigue como hoy: leer, anotar, transponer y escuchar no piden cuenta.

## Dónde

**En Vercel, dentro del plan gratuito.** El [tráfico incluido](https://vercel.com/docs/plans/hobby), 100 GB por mes, sobra: son unas 11.000 primeras visitas a la app.

- La web va en un proyecto aparte del conversor, así publicar una no toca al otro. El cupo de la cuenta es compartido: si se agotara, [Vercel puede pausar los dos](https://vercel.com/docs/limits/fair-use-guidelines).
- El plan gratuito es para uso personal, sin fines comerciales. Si algún día se cobra algo, hay que mudarla.
- **El instalador se descarga de GitHub**, que [no limita el tráfico](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases) de sus archivos publicados. Así no gasta el cupo de Vercel.

## Dirección

Consultado el 26 de diciembre de 2026. Se eligió `mipartitura.vercel.app`, que es gratis y ya está creada.

| | Libres | Precio |
|---|---|---|
| Gratis, de Vercel | `mipartitura`, `tupartitura`, `partituracoral`, `partituraviva`, `miatril` (`.vercel.app`) | Nada |
| `.com` | `partituracoral`, `partituraapp`, `partituracoro`, `miatril` | USD 11,90 por año |
| `.app` | `mipartitura`, `tupartitura`, `partituracoral`, `lapartitura`, `miatril` | USD 15 por año |
| `.dev` | `partitura` | USD 13 por año |
| `.com.ar` | `mipartitura`, `tupartitura`, `partituracoral`, `partituraapp` | Se paga en NIC Argentina |

Ocupadas: `partitura.com`, `partitura.app`, `partitura.com.ar` y `partitura.vercel.app`.

Un dominio que ya se tiene también sirve, con una subdirección como `partitura.midominio.com`. No cuesta nada más.

**La dirección queda.** Lo guardado en el navegador pertenece a la dirección: si después cambia, cada persona tiene que pasar sus obras con una copia.

## Qué tiene que hacer el dueño

- **Autorizar la dirección en Google Cloud**, para que el ingreso funcione en la web. En el cliente de tipo aplicación web: `https://mipartitura.vercel.app` como origen de JavaScript y `https://mipartitura.vercel.app/app/` como URI de redireccionamiento.
- **Crear la firma propia del instalador**, antes de ofrecerlo para descargar. Cambiarla después obliga a desinstalar la app ([por qué](09-compartir-con-el-coro.md#para-que-el-coro-tenga-la-app)).
- **Pasar los correos** de quienes pueden entrar.

## Cuidados

- Con un coro entero autorizado, el cupo para convertir se reparte entre todos: son unas 60 obras de 10 páginas por mes. En ese caso conviene separar dos permisos, entrar y convertir.
- Hoy la lista de correos está en dos servidores y cambiarla pide publicar de nuevo. Alcanza para pocas personas.
- Falta probarla en un iPhone real. Hasta ahora fue en uno simulado, y con un Google de prueba.
- La página lleva un enlace al código y a las licencias de Verovio, PDF.js y el piano.

## Está listo cuando

Lo marcado se comprobó con un Google y un servidor de prueba, en un iPhone simulado y en Chrome de computadora.

- [x] Una cuenta autorizada entra. Una sin permiso ve un aviso claro y no pasa.
- [ ] Lo mismo con el Google y los servidores reales, y una obra convertida desde la web.
- [x] Al sacar un correo de la lista, deja de poder convertir y copiar en el momento, y de entrar la próxima vez que se conecta.
- [x] En un iPhone, agregada al inicio, abre y reproduce una obra sin internet.
- [ ] Lo mismo en un iPhone y un Android reales.
- [x] Al publicar otra versión, las obras y anotaciones siguen.
- [ ] El instalador descargado se instala y se actualiza sin perder nada.
- [x] Se puede leer una voz en un teléfono sin tocar el tamaño.
- [x] La app de la tablet queda igual.

## Orden

1. Página de entrada, ingreso y app web, con el botón de descarga escondido.
2. Lo de iPhone y teléfonos: sin internet, inicio y tamaño.
3. Firma propia, primera versión en GitHub y botón de descarga.
