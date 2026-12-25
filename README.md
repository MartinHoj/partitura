# Partitura

App para leer, anotar y transponer partituras de canto. Está pensada para una tablet Android, y usa la misma base para la web.

**Estado**: en desarrollo. Hoy la app guarda una biblioteca de PDF y MusicXML en el dispositivo. Permite anotar con resaltador, lápiz, texto y símbolos, transponer la obra o una sola parte, y ocultar partes. También convierte un PDF, un escaneo o fotos de las hojas a partitura digital, con letra y acordes, y ayuda a corregir los errores con el PDF al lado. La partitura digital se puede escuchar, con volumen por parte, y se le pueden ocultar compases. Las páginas pasan con el dedo o con un pedal Bluetooth. Las obras se copian en un archivo o en línea. Convertir y copiar en línea piden una cuenta de Google autorizada.

- [Alcance y tareas](docs/alcance.md)
- [Glosario](GLOSSARY.md)
- [Decisiones de arquitectura](docs/adr)

## Estructura

| Carpeta | Qué tiene |
|---|---|
| `app` | La app: TypeScript, React, Verovio y Capacitor |
| `conversor` | Conversión de PDF a partitura digital, en Python |
| `servidor` | La función de Vercel que crea la máquina que convierte, y la de Neon que sincroniza (`sincro`) |

## Desarrollo

App en el navegador:

```bash
cd app && pnpm install && pnpm dev
```

APK de prueba (Node 26, el SDK de Android y `JAVA_HOME` apuntando al Java de Android Studio):

```bash
cd app && pnpm apk
```

Conversor, con [uv](https://docs.astral.sh/uv/). El segundo paso baja los modelos de homr y de PaddleOCR, y solo hace falta la primera vez:

```bash
cd conversor && uv run pytest
uv run python -m partitura_conversor.modelos
uv run python -m partitura_conversor.convertir obra.pdf
```

Servidor, con la [CLI de Vercel](https://vercel.com/docs/cli) y un proyecto enlazado en `servidor`:

```bash
cd servidor && pnpm install && pnpm test
pnpm publicar
```

La sincronización y el conversor de respaldo van en Neon. Se declaran en `servidor/neon.ts`, y las variables van en `servidor/.env.neon`, que no se sube:

```bash
cd servidor && pnpm publicar:neon
```

Las tablas se crean solas en el primer uso. Para desarrollar sin tocar Neon, `node scripts/local.ts` levanta la sincronización en la computadora, con una base en memoria.

### Ingreso con Google

El identificador de Google y la dirección del servidor están en la app, y el servidor solo atiende a los correos autorizados. Para usar un servidor propio, armá la app con `VITE_SERVIDOR`, `VITE_SINCRO`, `VITE_CONVERSOR` y `VITE_GOOGLE_CLIENTE`. En un mismo proyecto de Google Cloud hacen falta dos clientes de OAuth:

- **Aplicación web**: su identificador va en `VITE_GOOGLE_CLIENTE` y, en Vercel y en Neon, en `GOOGLE_CLIENTE`.
- **Android**: con el paquete `io.github.martinhoj.partitura` y la huella SHA-1 de la clave que firma el APK. No se copia en ningún lado.

En los dos va además `CORREOS_AUTORIZADOS`, con los correos separados por comas. Sin esas dos variables, el servidor rechaza a todos.

## Partituras y derechos de autor

Este repositorio no incluye partituras con derechos de autor. Los ejemplos son de dominio público.

## Licencia

[AGPL-3.0](LICENSE). La conversión usa [homr](https://github.com/liebharc/homr) (AGPL-3.0), un modelo de [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) pasado a ONNX por [RapidOCR](https://github.com/RapidAI/RapidOCR) (Apache-2.0) y el dibujo, [Verovio](https://www.verovio.org) (LGPL-3.0). El ingreso usa [capacitor-social-login](https://github.com/Cap-go/capacitor-social-login) (MPL-2.0). El PDF se muestra con [PDF.js](https://mozilla.github.io/pdf.js/) (Apache-2.0). La tipografía de la letra es Tinos (OFL-1.1).
