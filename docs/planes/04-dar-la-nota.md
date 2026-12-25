# 4. Dar la nota

**Hecho**, con el acorde manteniendo apretado. Lo que suena se comprobó sobre el sonido grabado.

**Tamaño:** chico · **Depende de:** nada · **Lo usan después:** los planes 8, 10 y 11

## Qué cambia para el cantante

Un botón redondo ♪ abajo a la izquierda, sobre la partitura. Al tocarlo suena la nota con la que entra su voz en la página que está mirando, y se ve el nombre: "Sol".

- La primera vez pregunta cuál es su parte, si hay más de una. Propone la que parece cantada.
- Suena en el tono que eligió, no en el original.
- En una obra que solo tiene PDF, la app no sabe qué nota es. Ahí abre las doce notas para elegir una, y la recuerda para esa obra.

## Una pieza nueva: "Mi parte"

La app necesita saber cuál de las partes canta él. Se elige una vez por obra y sirve también para grabarse, sugerir el tono y ver la afinación.

Incluye una opción importante: **Canto una octava más abajo**. Muchos hombres leen en clave de sol y suenan una octava por debajo. Sin esto, la nota saldría aguda y el tono sugerido sería cualquiera.

Se sincroniza con la obra, junto con el tono y las partes ocultas.

## Cómo se hace

1. **Separar el sonido** de una nota de `reproductor.ts` a `sonidos.ts`, para usarlo sin tocar la obra.
2. **Buscar la nota** en `musica.ts`: la primera de su parte desde el primer compás a la vista. Las notas ligadas ya se leen como una sola.
3. **Guardar `miParte`** en la lectura de la obra, y sumarla a lo que se sincroniza (`deObra`, `aObra`, `juntarObras`). El servidor guarda esos datos sin mirarlos, así que no hay que publicar nada.
4. **Botón y nombre** en los dos lectores. No va en la barra porque ya está completa. En la digital, los botones sobre la hoja ya no pasan de página; en el PDF hay que agregar ese control.

## Cuidados

- Un toque sin querer suena en pleno ensayo. El botón es chico, no aparece mientras se anota, y se puede ocultar en **Ajustes**.
- El sonido tiene que salir enseguida: se prepara al abrir la obra y no al tocar.

## Está listo cuando

- [x] La nota es la correcta en una obra transpuesta, con una parte movida aparte, y empezando en una página del medio.
- [x] Con "una octava más abajo", suena una octava más abajo.
- [x] En un PDF sin digital se elige la nota, y sigue elegida al volver a abrir.
- [x] Tocar el botón no pasa de página.

## Para decidir

- **¿Solo su nota, o también el acorde?** Muchos directores dan el acorde. Recomiendo empezar por la nota, y sumar el acorde manteniendo apretado.
