# 1. Abrir desde WhatsApp o el correo

**Hecho.** Falta probarlo en la tablet con WhatsApp y el correo.
**Tamaño:** chico a mediano · **Depende de:** nada · **Lo usa después:** el plan 9

## Qué cambia para el cantante

Toca el PDF que le mandaron, elige Partitura y la obra se abre. Hoy tiene que guardarlo y buscarlo con **Agregar**.

- También funciona con **Compartir → Partitura**, con uno o varios archivos.
- Varias fotos compartidas juntas quedan como una sola obra, igual que al agregarlas.
- Si ya tiene ese mismo archivo, la app pregunta: **Abrir la que tengo** o **Agregar otra**.

## Cómo está hoy

- `AndroidManifest.xml` solo declara el ícono de inicio: Android no ofrece Partitura para abrir nada.
- El plugin App de Capacitor avisa cuando se *abre* un archivo, pero ignora lo que se *comparte* y no da el nombre del archivo, que es de donde sale el título.
- Reconocer, comprobar y guardar un archivo ya está resuelto, pero dentro de `Biblioteca.tsx`.

## Cómo se hace

1. **Separar `agregar`** de `Biblioteca.tsx` a `agregar.ts`, para poder llamarlo desde cualquier pantalla. No cambia nada a la vista.
2. **Declarar qué recibe la app** en el manifiesto:

   | Acción | Tipos |
   |---|---|
   | Abrir | PDF, MusicXML |
   | Compartir uno o varios | PDF, imágenes, MusicXML, y archivos sin tipo conocido (así suele llegar un `.mxl`) |

3. **Plugin propio en Java** (`Recibidos`), registrado en `MainActivity`. Copia cada archivo a la carpeta temporal de la app, con su nombre, y avisa. Se copia porque el permiso para leerlo se pierde al cerrar la pantalla.
4. **`App.tsx`** toma lo recibido al arrancar y mientras está abierta, lo agrega y abre la obra. Atrás vuelve a la biblioteca.
5. **Reconocer repetidos:** guardar una huella (SHA-256) de cada archivo. Las obras que ya están la calculan la primera vez que haga falta.

Se hizo con un plugin propio, de un solo archivo. Había dos ya hechos: `send-intent` es para Capacitor 7, y `@capgo/capacitor-share-target` sumaba otra dependencia para algo chico.

## Cuidados

- Otra app puede mandar cualquier cosa. El nombre se limpia para que no pueda escribir fuera de la carpeta temporal, no se aceptan direcciones que apunten a los datos de Partitura, y hay un tope de tamaño.
- Al volver desde las apps recientes, Android puede entregar el mismo archivo otra vez: se marca como ya recibido.
- Las anotaciones y correcciones ya se guardan en el momento, pero un texto a medio escribir se perdería. Si hay un cuadro abierto, la obra nueva se agrega y se abre recién al cerrarlo.

## Está listo cuando

- [x] Un PDF abierto desde Archivos entra con su nombre, con la app cerrada y con la app abierta.
- [x] Dos fotos compartidas desde la galería quedan en una sola obra.
- [x] El mismo PDF dos veces pregunta, y no duplica.
- [x] Un archivo que no es una partitura muestra el mismo aviso que hoy.
- [x] Cerrar la app y volver desde las recientes no lo agrega de nuevo.
- [x] Un texto a medio escribir no se pierde si llega un archivo.
- [ ] Probado en la tablet con un PDF real de WhatsApp y uno del correo. El emulador no alcanza para esto.

## Para decidir

- **¿Aparecer también al compartir fotos?** Recomiendo que sí: es la forma más corta de cargar una hoja en papel. El costo es ver Partitura en la lista al compartir cualquier foto.
