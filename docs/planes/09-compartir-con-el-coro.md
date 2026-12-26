# 9. Compartir con el coro

**Hecho,** también para listas completas. Falta probarlo por WhatsApp entre dos dispositivos. Para repartir la app falta lo de [abajo](#para-que-el-coro-tenga-la-app), que depende de cuentas y decisiones del dueño.

**Tamaño:** mediano · **Depende de:** el plan 1 (recibir) y el 7 (PDF con marcas) · **Se suma:** el plan 2 (mandar una lista)

## Qué cambia para el cantante

Un botón **Compartir** al editar la obra, con dos opciones:

- **Para quien usa Partitura:** un archivo con el PDF, la partitura digital corregida y, si quiere, las anotaciones. Quien lo recibe lo toca y la obra aparece en su biblioteca.
- **Para cualquiera:** un PDF, con o sin anotaciones. Es el del plan 7.

Se manda por WhatsApp, correo o lo que use. No hay servidor ni cuentas nuevas.

Lo mejor de esto: una sola persona convierte y corrige la obra, y el resto la recibe lista.

## Cómo está hoy

- La copia en un archivo ya guarda por obra los originales, la digital y las marcas, y sabe recuperarlas sin duplicar.
- Recuperar una copia trae también el tono y las partes ocultas de quien la hizo. Para compartir no sirve: un bajo no quiere recibir los ajustes de una soprano.

## Cómo se hace

1. **Archivo `Título.partitura`:** el mismo formato de la copia, con una sola obra y sin nada personal. No lleva el tono, "Mi parte", por dónde iba, ni grabaciones.
2. **Recibir** (`importar.ts`): se reconoce por el contenido, no por el nombre, porque WhatsApp puede no informar el tipo de archivo.
3. **Si la obra ya está,** se actualiza sin pisar lo propio:

   | Qué llega | Qué pasa |
   |---|---|
   | Anotaciones nuevas | Se suman a las propias |
   | Anotaciones que él borró | Siguen borradas |
   | Su tono, sus partes ocultas | No cambian |
   | Una partitura digital más nueva | Se reemplaza, y si él había corregido algo, pregunta antes |

4. **Vista previa antes de agregar:** título, qué trae y cuántas anotaciones.
5. **Segunda etapa:** mandar una lista completa en un solo archivo.

## Para que el coro tenga la app

Compartir el archivo es la parte fácil. Repartir la app necesita esto:

- **Firma propia.** Hoy el instalador usa la clave de prueba de una computadora. Si esa clave se pierde, no se puede actualizar la app sin desinstalarla, y eso borra lo que no esté en una copia. Conviene cambiarla **antes** de repartirla.
- **Registro en Google.** En 2027, Android va a exigir en todo el mundo que las apps instaladas por fuera de la tienda sean de un desarrollador registrado. Google anunció una cuenta gratuita y sin documento para repartir a una cantidad limitada de dispositivos, que es la que serviría acá. La cuenta completa cuesta USD 25 y queda descartada. Sin registro, cada persona tendría que pasar por una instalación avanzada ([detalle](https://support.google.com/android-developer-console/answer/16561738?hl=en)).
- **iPhone.** No hay versión. Podrían usar la app desde el navegador si se [publica la web](14-publicar-la-web.md), que hoy no está publicada.
- **Sin cuenta.** Leer, anotar, transponer y escuchar funcionan sin ingresar. Convertir y la copia en línea quedan solo para los correos autorizados: el cupo gratuito no alcanza para un coro.

## Cuidados

- Un archivo recibido viene de afuera: se comprueba entero antes de guardar nada, con límite de tamaño.
- Si el director borra una marca y manda la obra de nuevo, a los demás no se les borra.
- Mandar una partitura con derechos es responsabilidad de quien la manda, igual que hoy con el PDF. La app no publica nada.

## Está listo cuando

- [ ] Una obra va de un dispositivo a otro por WhatsApp y se ve igual, con sus marcas. En el emulador ya está probado con otras apps: las hojas quedan idénticas.
- [x] Recibirla dos veces no duplica nada ni cambia el tono propio.
- [x] El archivo no contiene ajustes personales, revisado por dentro.
- [x] Un archivo dañado o de una versión más nueva da un aviso claro y no toca la biblioteca.

## Para decidir

- **¿Un archivo por WhatsApp o una biblioteca compartida en línea?** Recomiendo el archivo: es gratis, funciona sin cuentas y alcanza para un coro.
- **¿Las anotaciones van incluidas?** Recomiendo preguntar cada vez, con "sin anotaciones" elegido de entrada: suelen ser personales.
- **¿Qué usan los demás: Android, iPhone o papel?** De esto depende si vale la pena publicar la web. Si casi nadie usa Android, alcanza con el plan 7.
