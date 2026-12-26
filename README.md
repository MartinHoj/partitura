# Partitura

App gratuita para leer, anotar y transponer partituras de canto. Está pensada para una tablet Android. También se usa desde el navegador, con una cuenta autorizada: [mipartitura.vercel.app](https://mipartitura.vercel.app).

Nació para un cantante de coro que leía sus partituras en un lector de PDF común. Quería marcarlas con el dedo y, cuando hiciera falta, subirlas o bajarlas de tono.

<p>
  <img src="docs/capturas/pdf-anotado.png" width="24%" alt="Un PDF con resaltador, lápiz, una respiración y un texto">
  <img src="docs/capturas/digital.png" width="24%" alt="La misma obra convertida a partitura digital">
  <img src="docs/capturas/tono-y-partes.png" width="24%" alt="El panel para cambiar el tono de la obra o de una parte">
  <img src="docs/capturas/escuchar.png" width="24%" alt="La partitura sonando, con el compás señalado">
</p>

**Para usarla, leé el [instructivo](docs/instructivo.md).** También está dentro de la app, en **Ayuda**: es el mismo archivo.

## Qué hace

- **Lee** PDF, fotos de las hojas y MusicXML. Los abre directo desde WhatsApp o el correo. Pasa de página, entera o de a media, con el dedo o con un pedal Bluetooth, y funciona sin internet.
- **Busca partituras libres**: más de 1.400 canciones de dominio público que se agregan con un toque.
- **Anota** con resaltador, lápiz, texto y símbolos musicales. En la partitura digital, las marcas siguen a la música.
- **Convierte** un PDF, un escaneo o una foto a partitura digital, con notas, letra y acordes. El original siempre queda guardado.
- **Transpone** toda la obra o una sola parte, por semitonos, por octavas o por tonalidad.
- **Sugiere el tono** que mejor le queda a tu voz, y señala las notas que quedan fuera de tu registro.
- **Oculta** partes o compases, por ejemplo el piano, para ver solo la voz.
- **Toca** la partitura, con velocidad y volumen por parte.
- **Corrige** los errores de la conversión, con el original al lado.
- **Cambia de colores**: fondo claro, sepia, oscuro o negro, también en la partitura, y cinco colores para los botones.
- **Da la nota** con la que entra tu voz, en el tono elegido.
- **Repite un tramo** con metrónomo y cuenta previa, para estudiarlo.
- **Te graba** mientras cantás con el acompañamiento, para escucharte después. Las grabaciones quedan en la tablet.
- **Dice si estás afinado**, con un afinador mientras cantás o con los compases para repasar después de grabarte.
- **Arma listas** para ensayos y conciertos, y pasa de una obra a la siguiente sin volver a la biblioteca.
- **Reconoce las voces del coro**: dice Soprano, Tenor 1 o Bajo 2, y se puede corregir.
- **Saca la partichella**, la partitura de una sola voz, para guardarla, corregirla o imprimirla.
- **Exporta a PDF** la partitura con tus anotaciones, o transpuesta y limpia, para imprimirla o mandarla.
- **Comparte** una obra o una lista completa con otra persona que use Partitura, en un archivo y sin cuentas.
- **Guarda copias** en un archivo o en línea, entre dispositivos.

## Estado

En desarrollo, y ya se puede usar. Todavía no hay una versión para descargar: hay que armar el APK, como se explica [más abajo](#desarrollo).

- La conversión de un PDF original suele salir bien. Con escaneos y fotos hay más errores, y conviene revisar el resultado.
- Se probó en un emulador de Android. Falta probar el pedal con uno real, y grabarse y afinar en una tablet, con auriculares y una voz real.
- Convertir y copiar en línea usan servidores gratuitos con cupo limitado, solo para cuentas de Google autorizadas. Lo demás funciona sin cuenta. Para darle acceso a otras personas, se puede [montar un servidor propio](#servidor-propio).

Lo hecho y lo que falta está en [alcance y tareas](docs/alcance.md).

## Cómo está hecha

| Carpeta | Qué tiene |
|---|---|
| [`app`](app) | La app: TypeScript, React, Verovio y Capacitor |
| [`web`](web) | La página de entrada y lo que suma la versión del navegador: uso sin internet, íconos y publicación |
| [`conversor`](conversor) | Conversión de PDF a partitura digital, en Python |
| [`servidor`](servidor) | La función de Vercel que crea la máquina que convierte, y las de Neon: la copia en línea y el conversor de respaldo |

Las obras se guardan primero en el dispositivo. Para convertir, la app manda el PDF a una máquina temporal de Vercel, que se borra al terminar. Si Vercel falla, sigue Neon desde la página en que quedó.

El [glosario](GLOSSARY.md) explica los términos del proyecto, y las [decisiones de arquitectura](docs/adr), por qué está hecha así.

## Desarrollo

Hacen falta [Node](https://nodejs.org) 26 y [pnpm](https://pnpm.io). Para el conversor, además, [uv](https://docs.astral.sh/uv/).

App en el navegador:

```bash
cd app && pnpm install && pnpm dev
```

APK de prueba. Necesita el SDK de Android, y `JAVA_HOME` apuntando al Java de Android Studio:

```bash
cd app && pnpm apk
```

Queda en `app/android/app/build/outputs/apk/debug/app-debug.apk`.

Para instalar en una tablet, `pnpm instalador` arma la misma app sin las herramientas de desarrollo, en `app/android/app/build/outputs/apk/release/app-release.apk`. Las dos llevan la firma de la computadora que las arma (`~/.android/debug.keystore`). Guardá una copia de ese archivo en un lugar privado: con otra firma no se puede actualizar la app sin desinstalarla.

La web completa, con la página de entrada en español e inglés (los textos están en `web/textos/`) y la app en `/app/`. Queda en `web/sitio`:

```bash
cd app && pnpm web
```

Conversor. El segundo paso baja los modelos de homr y de PaddleOCR, y solo hace falta la primera vez:

```bash
cd conversor
uv run python -m partitura_conversor.modelos
uv run python -m partitura_conversor.convertir obra.pdf
```

Pruebas:

```bash
cd app && pnpm test
cd servidor && pnpm install && pnpm test
cd conversor && uv run pytest
```

## Servidor propio

El servidor solo atiende a los correos autorizados. Para usar uno propio hacen falta una cuenta de Vercel, una de Neon y un proyecto de Google Cloud. Alcanza con los planes gratuitos.

1. En Google Cloud, creá dos clientes de OAuth en el mismo proyecto:
   - **Aplicación web**: su identificador va en `VITE_GOOGLE_CLIENTE` y en `GOOGLE_CLIENTE`.
   - **Android**: con el paquete `io.github.martinhoj.partitura` y la huella SHA-1 de la clave que firma el APK. No se copia en ningún lado.
2. En Vercel y en Neon, definí `GOOGLE_CLIENTE` y `CORREOS_AUTORIZADOS`, con los correos separados por comas. Sin esas dos variables, el servidor rechaza a todos. Las de Neon van en `servidor/.env.neon`, que no se sube.
3. Publicá la función de Vercel con la [CLI de Vercel](https://vercel.com/docs/cli) y el proyecto enlazado en `servidor`:

   ```bash
   cd servidor && pnpm publicar
   ```

4. Publicá la web en otro proyecto de Vercel, con `web/sitio` enlazado a él. En el cliente de Google de tipo aplicación web, agregá la dirección como origen de JavaScript, y la misma con `/app/` al final como URI de redireccionamiento:

   ```bash
   cd app && pnpm publicar:web
   ```

   Si usás otros servidores, cambiá sus direcciones también en `web/vercel.json`.
5. Publicá la copia en línea y el conversor de respaldo en Neon. Se declaran en `servidor/neon.ts`, y las tablas se crean solas en el primer uso:

   ```bash
   cd servidor && pnpm publicar:neon
   ```

6. Armá la app con `VITE_SERVIDOR`, `VITE_SINCRO`, `VITE_CONVERSOR` y `VITE_GOOGLE_CLIENTE`.

Para desarrollar sin tocar Neon, `node scripts/local.ts` levanta la copia en línea en la computadora, con una base en memoria.

## Partituras y derechos de autor

Este repositorio no incluye partituras con derechos de autor. Los ejemplos y las capturas usan la *Oda a la alegría*, de Beethoven y Schiller, que es de dominio público. El catálogo de partituras libres trae solo los datos de cada canción, y el [plan 15](docs/planes/15-partituras-libres.md#derechos-de-autor) cuenta cómo se revisaron sus derechos.

## Licencia

[AGPL-3.0](LICENSE). Usa estos proyectos:

| Proyecto | Para qué | Licencia |
|---|---|---|
| [homr](https://github.com/liebharc/homr) | Leer las notas | AGPL-3.0 |
| [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR), pasado a ONNX por [RapidOCR](https://github.com/RapidAI/RapidOCR) | Leer la letra y los acordes | Apache-2.0 |
| [Verovio](https://www.verovio.org) | Dibujar la partitura digital | LGPL-3.0 |
| [PDF.js](https://mozilla.github.io/pdf.js/) | Mostrar el PDF | Apache-2.0 |
| [capacitor-social-login](https://github.com/Cap-go/capacitor-social-login) | Ingresar con Google | MPL-2.0 |
| Tinos | Tipografía de la letra | OFL-1.1 |
| [Salamander Grand Piano](https://archive.org/details/SalamanderGrandPianoV3), de Alexander Holm, recortado y afinado para la app | El sonido del piano | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| [OpenScore Lieder](https://github.com/OpenScore/Lieder) | Las partituras libres | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
