# 11. Afinación en vivo

**Hecho.** El reconocimiento es propio (`afinacion.ts`), sin sumar bibliotecas. Dos partes:

- **Afinador** (`Afinador.tsx`): en PDF y en digital, con el La de referencia ajustable.
- **Resumen por compás** (`ResumenDeAfinacion.tsx`): se saca de una grabación del plan 8, no mientras canta. Así usa el mismo atraso medido y se puede volver a mirar.

En el emulador, con voces inventadas de altura conocida:

- La demora total quedó entre 60 y 180 milésimas, según el emulador. Lo propio de la app son unas 100 o menos.
- El resumen encontró todos los errores puestos a propósito y no marcó otros, también una octava más abajo y en otro tono.
- Pasar de página va igual de fluido, aun con el procesador seis veces más lento.

Falta la prueba en la tablet, con una voz real.

**Tamaño:** grande · **Depende de:** los planes 4 ("Mi parte") y 8 (micrófono) · **Primero:** una prueba en la tablet que decide si se hace

## Qué cambia para el cantante

Canta y ve si está alto, bajo o en la nota. En dos pasos:

- **Afinador:** muestra el nombre de la nota que canta y cuánto se desvía. Sirve para cualquier obra, también en PDF.
- **Con la partitura:** compara con la nota escrita de su parte mientras suena el acompañamiento en los auriculares. Al terminar, muestra en qué compases se desvió.

Todo pasa en la tablet. El sonido del afinador no se guarda ni se manda.

## Cómo está hoy

- La app ya sabe qué nota tiene que sonar en cada momento, en el tono elegido.
- El navegador interno tiene lo necesario para escuchar y procesar el sonido.
- Hay una biblioteca libre y chica para reconocer la altura: `pitchy` (33 KB). No se actualiza desde enero de 2024, así que se compara con una versión propia.

## Primero, la prueba

Una pantalla provisoria en la Lenovo, con una voz real. Mide tres cosas:

| Qué se mide | Para seguir |
|---|---|
| Demora entre cantar y verlo | Hasta 150 milésimas de segundo |
| Aciertos en notas sostenidas, graves y agudas | 95 % |
| Fluidez al pasar de página mientras escucha | Igual que sin escuchar |

Los límites son un punto de partida: lo que decide es si a él le resulta útil. Las notas graves son las más difíciles, porque necesitan un trozo de sonido más largo para reconocerse.

**Si no llega,** queda el análisis después de cantar, sobre la grabación del plan 8. Ahí la demora no importa.

## Cómo se hace

1. **Prueba** y decisión.
2. **`afinacion.ts`:** toma el sonido, reconoce la altura y descarta lo que no es una nota: consonantes, respiraciones, ruido.
3. **Afinador:** la nota y una marca que se mueve. Promedia un instante, para que el vibrato no parezca desafinación.
4. **Con la partitura:** compara con la nota esperada, corrigiendo el atraso medido en el plan 8.
5. **Resumen** por compás al terminar. Tocar uno lleva ahí y permite repetirlo (plan 3).
6. **Registro automático:** cantar la nota más grave y la más aguda completa el plan 10.

## Cuidados

- Sirve para practicar solo. En un ensayo, el micrófono escucha a todos.
- Necesita auriculares: si no, reconoce el acompañamiento en lugar de la voz.
- Un piano desafinado o un coro que baja no coinciden con la referencia. Se puede correr el La de 440.
- Verse en rojo todo el tiempo desanima y saca la vista de la partitura. La señal es chica, y con margen amplio antes de marcar un desvío.

## Está listo cuando

- [x] Reconoce bien sonidos de prueba de altura conocida, de Mi grave a Do agudo, con y sin vibrato.
- [x] No marca nada en silencio ni con ruido de ambiente.
- [ ] Pasa los tres límites en la tablet, con la partitura a la vista.
- [ ] Media hora de uso no calienta la tablet ni gasta batería de más.

## Para decidir

- **¿Verlo mientras canta o solo al terminar?** Recomiendo empezar por el afinador simple y el resumen al final. Mirar una aguja mientras se lee la música es difícil.
