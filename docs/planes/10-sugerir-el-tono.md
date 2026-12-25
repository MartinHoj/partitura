# 10. Sugerir el tono

**Hecho.** El registro se marca en `MiRegistro.tsx`, y la sugerencia está en `ComoTeQueda.tsx`. Si hay dos voces en un pentagrama, cuenta la que se eligió en **Mi parte**.

**Tamaño:** chico a mediano · **Depende de:** el plan 4 ("Mi parte") · **Mejora con:** el plan 11

## Qué cambia para el cantante

Marca una vez su registro: la nota más grave y la más aguda que canta cómodo. Después, en **Tono y partes**, cada obra le dice cómo le queda:

> Tu parte va de Do a Sol. 6 notas quedan por encima de tu registro.
> **Probar 2 semitonos más abajo (Re mayor)**

- Tocar la sugerencia cambia el tono. Se vuelve al original con − y +, como siempre.
- Las notas fuera del registro se pueden ver señaladas en la partitura.
- Sirve sobre todo como solista. En el coro el tono lo elige el director, y ahí avisa qué notas van a costar.

## Cómo está hoy

- `leerMusica` ya da la altura real de cada nota y cuánto dura, con el tono aplicado.
- Cambiar el tono de toda la obra ya funciona.
- No hay ningún dato sobre la voz de quien canta.

## Cómo se hace

1. **Marcar el registro** (`Registro.tsx`): se parte de soprano, contralto, tenor o bajo, y se ajusta con − y + en cada extremo. Cada nota suena al tocarla, para probarla cantando.
2. **Calcular** (`registro.ts`): para cada tono entre 12 semitonos abajo y 12 arriba, cuánto tiempo de música queda fuera del registro. El tiempo importa más que la cantidad: una nota aguda larga cuesta más que una de paso.
3. **Elegir** el tono con menos tiempo afuera. Si empatan, el más cercano al original, y después el de menos sostenidos y bemoles.
4. **Mostrarlo** en el panel **Tono y partes**, con la tonalidad que resulta.
5. **Señalar** las notas fuera del registro, con un botón para verlas u ocultarlas.

El registro es de la persona, no de la obra. Se guarda en la tablet y también en la copia en un archivo.

## Cuidados

- Si la parte tiene acordes o se divide en dos voces, no se sabe cuál canta él. Se avisa y se cuentan todas las notas.
- La opción **Canto una octava más abajo** del plan 4 cambia todo el resultado. Se muestra junto a la sugerencia, para poder revisarla.
- Los errores de conversión pueden inventar una nota altísima. Si una sola nota está muy lejos del resto, se señala como posible error y no se cuenta.
- Si ya está dentro del registro, lo dice y no sugiere nada.

## Está listo cuando

- [x] Las pruebas cubren una obra que entra, una que se resuelve moviéndola, y una que no entra en ningún tono.
- [x] Con una parte movida aparte, la sugerencia tiene en cuenta ese cambio.
- [x] La sugerencia coincide con lo que elegiría una persona en tres obras conocidas: Noche de paz, el Himno a la Alegría y el Ave María de Schubert.
- [x] Los compases ocultos no se cuentan.

## Para decidir

- **¿Un registro o dos?** Se puede distinguir "cómodo" de "llego, pero me cuesta". Recomiendo empezar con el cómodo.
- **¿Mostrar el aviso siempre o solo al abrir el panel?** Recomiendo solo en el panel. En un ensayo, un aviso que no se pidió distrae.
