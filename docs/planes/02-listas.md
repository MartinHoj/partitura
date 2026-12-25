# 2. Listas para ensayos y conciertos

**Hecho.** Falta publicar el servidor en Neon: hasta entonces, las listas quedan solo en cada tablet y las obras se copian como siempre.

**Tamaño:** mediano a grande · **Depende de:** publicar un cambio en Neon · **Lo usa después:** el plan 9

## Qué cambia para el cantante

Arma una lista, por ejemplo "Concierto de abril", con las obras en orden. Al abrirla, pasa de una a la siguiente sin volver a la biblioteca, también con el pedal.

- La biblioteca tiene dos pestañas: **Obras** y **Listas**.
- En una lista se agregan obras, se ordenan con ↑ ↓ y se sacan. Sacar una obra de la lista no la elimina.
- Al leer, arriba dice "2 de 8". En la última página, tocar para avanzar abre la obra siguiente en su primera página. Para atrás, abre la anterior en la última.
- Una obra puede estar en varias listas.

## Cómo está hoy

- La biblioteca es una sola lista de obras, por la última que se abrió, con buscador.
- La obra abierta vive en el historial (`App.tsx`), y los dos lectores frenan en la primera y la última página.
- La copia en línea solo acepta dos tipos de datos: la base tiene la regla `tipo in ('obra', 'marca')`.

## Cómo se hace

1. **Datos** (`datos.ts`): una lista tiene nombre, fecha opcional y las obras en orden. Va en un almacén nuevo, con la base en versión 4. Las obras no se tocan.
2. **Pantallas:** `Listas.tsx`, con crear, renombrar, ordenar, agregar varias obras juntas y eliminar.
3. **Pasar de obra:** los lectores avisan cuando se quiere seguir más allá del final (`alPasarse`). El historial guarda en qué lista y lugar está, y se reemplaza al pasar: así Atrás vuelve a la lista y no recorre las obras una por una.
4. **Copia en un archivo:** se suman las listas al índice. Una app anterior las ignora, así que el formato no cambia.
5. **Copia en línea:** la regla de la base y la comprobación de `sincro.ts` aceptan `lista`. La tabla ya existe, así que la regla se cambia con una instrucción aparte que se pueda repetir.

## Orden para publicar

El servidor va primero. Si una app nueva manda una lista al servidor viejo, este rechaza todo el envío, también las anotaciones. Al revés no hay problema: una app vieja ignora las listas.

La app nueva tiene que pedir una vez todo desde el principio, porque la versión anterior pudo haber pasado de largo listas creadas en otro dispositivo.

Entra en el plan gratuito de Neon: una lista ocupa menos que una anotación.

## Cuidados

- Si se elimina una obra, desaparece de las listas. Si todavía no llegó desde otro dispositivo, su lugar se conserva.
- Si la misma lista cambia en dos dispositivos, gana el último cambio completo.
- En un concierto no puede haber demora entre obras. La siguiente se prepara por adelantado: en el emulador, una partitura de 190 compases pasó de 1 segundo a 0,2.

## Está listo cuando

- [x] Se recorre una lista de tres obras con PDF y digital mezcladas, ida y vuelta, con toques y con un teclado que imite al pedal.
- [x] Atrás vuelve siempre a la lista, en el lugar donde estaba.
- [x] Una lista hecha en un dispositivo aparece en el otro, en el mismo orden.
- [x] Una copia en un archivo se recupera con sus listas.
- [x] La app anterior sigue sincronizando con el servidor nuevo.

## Para decidir

- **¿Abrir cada obra en la primera página o donde quedó?** Recomiendo la primera: en un concierto se empieza por el principio.
- **¿Pasar directo a la obra siguiente o mostrar antes "Sigue: …"?** Recomiendo directo, con el título a la vista unos segundos. Un paso de más molesta con el pedal.
- **¿El mismo tema en otro tono según la lista?** Recomiendo que no por ahora: el tono es de la obra.
