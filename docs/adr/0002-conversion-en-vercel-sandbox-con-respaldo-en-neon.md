# Conversión página por página en Vercel Sandbox, con respaldo en Neon

homr lee las notas, y la letra y los acordes se toman del texto que el PDF ya trae, usando la posición de cada nota que informa homr. En un escaneo o una foto los lee un modelo de PaddleOCR. Cada página se convierte por separado en una máquina temporal de Vercel Sandbox. Si falla o no queda cupo, la app sigue desde esa página con una función de Python en Neon. Los dos corren el mismo convertidor y ninguno pide tarjeta.

Medido el 24 de diciembre de 2026 con una página de dominio público de 19 compases, voz y piano. La música salió igual en los dos y en una Mac, que tarda 27 segundos.

| | Vercel Sandbox (1 procesador x86, 2 GB) | Neon Functions |
|---|---|---|
| Por página | 30 s | 150 s |
| Preparación | 9 s por máquina | ninguna |
| Memoria usada | 650 MB | 770 MB |
| Cupo gratuito por mes | 5 horas de procesador | 10 horas de cálculo |
| Obras de 10 páginas por mes | casi 60 | unas 24 |

Vercel Sandbox va primero porque es cinco veces más rápido y rinde más del doble. Los dos están publicados.

## Considered Options

- **Vercel Functions**: 5 minutos por llamada y 4 horas de procesador por mes. Comparte cuenta con Vercel Sandbox, así que no suma un respaldo independiente.
- **Google Cloud Run**: le sobra capacidad, pero pide tarjeta.
- **Hugging Face Spaces**: los contenedores ya no son gratuitos.
- **En la tablet**: evita el servidor, pero necesita otra versión del convertidor y la tablet de referencia tiene 4 GB de RAM. Queda como tercera opción.
- **Audiveris**: lee la letra por OCR, pero no hizo falta con PDFs digitales.
- **rapidocr completo para los escaneos**: su detector de texto se confunde con los pentagramas. Alcanza con borrar la música y usar solo el lector, de 8 MB.

## Consequences

- Una función de Vercel comprueba la cuenta de Google contra una lista de correos y crea la máquina. El PDF va directo de la app a la máquina, porque las funciones aceptan hasta 4,5 MB.
- La máquina recibe una clave propia y no tiene salida a internet. Hay una sola por persona: pedir otra borra la anterior.
- La app pide las páginas de a una y guarda cada resultado. Si se corta, sigue desde la que falta.
- homr corre con un solo hilo. En Neon, con dos tarda más y gasta el doble de cupo.
- El paquete ocupa 253 MB de los 256 que admite Neon: casi no queda lugar. Por eso se deja afuera rapidocr, que homr usa solo para leer el título.
- Cada servidor funciona sin el otro: la app elige a cuál mandar la página y cada uno valida el ingreso por su cuenta. En Neon, el conversor le pregunta a la función de sincronización si la llave de la tablet vale.
- En Neon no queda memoria entre pedidos: el PDF viaja con cada página.
- La máquina se crea con un procesador x86, con límite de tiempo y sin persistencia, y se borra al terminar. En ARM tarda un 10 % más.
- Al agotarse el cupo, Vercel pausa la creación de máquinas y no cobra. Ahí entra Neon.
- Una página que el convertidor no entiende se marca para revisar. No se reintenta sin fin en los dos servidores.
- En un escaneo o una foto, primero se endereza la página. La letra sale con más errores que en un PDF digital: signos perdidos y palabras pegadas cuando la impresión es apretada.
- Si el escáner agregó su propio texto, no se usa, porque suele estar mal.
- Un PDF recortado conserva texto tapado de otras páginas. Se descarta comparando cada letra con la imagen de la página.
