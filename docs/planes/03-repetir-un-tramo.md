# 3. Repetir un tramo, con cuenta previa y metrónomo

**Hecho.** Medido sobre el sonido grabado en el emulador: doce vueltas, con un error máximo de 0,2 milisegundos.

**Tamaño:** mediano · **Depende de:** nada · **Lo usa después:** el plan 8

## Qué cambia para el cantante

En **Escuchar** toca **Repetir**, después el primer compás y el último. Ese tramo suena una y otra vez hasta que lo saca.

- El tramo elegido queda pintado en la partitura.
- **Cuenta previa:** un compás de golpes antes de empezar, para entrar a tiempo.
- **Metrónomo:** una barra más dentro de **Volumen**. En cero, no suena.
- La velocidad y el volumen por parte siguen funcionando igual.

Funciona en la partitura digital, como todo lo que suena.

## Cómo está hoy

- `Reproductor` programa las notas con 0,6 segundos de adelanto y toca de corrido desde cualquier compás.
- Elegir el primer y el último compás ya existe en **Ocultar compases**: se usa el mismo modo.
- `musica.ts` no lee la cifra de compás (4/4, 6/8). Sin eso no hay metrónomo.

## Cómo se hace

1. **Leer los pulsos** (`musica.ts`): dónde cae cada golpe y cuál es el fuerte.
   - En 6/8, 9/8 y 12/8 el pulso es de tres corcheas.
   - Una obra que empieza con un compás incompleto cuenta desde el final de ese compás.
   - Sin cifra escrita, se usa el largo del compás.
2. **Repetir sin cortes** (`reproductor.ts`): la vuelta siguiente se programa antes de que termine la actual. Volver a llamar a `tocar` dejaría un hueco de 0,12 segundos y se perdería el pulso.
3. **Golpes:** un sonido corto propio, más agudo en el primero. No hay que descargar nada.
4. **Pantalla** (`Escucha.tsx`, `Lector.tsx`): botón **Repetir**, y la señal que hoy marca un compás pasa a marcar un tramo.
5. **Recordarlo** en `lectura.sonido`, que ya es de cada dispositivo y no se sincroniza.

La barra de Escuchar ya está casi llena en la tablet parada. Por eso el metrónomo y la cuenta previa van dentro de **Volumen**, y solo se agrega un botón.

## Cuidados

- Una nota que empieza dentro del tramo y sigue después se corta al final.
- Si el tramo pasa por una repetición escrita, va por el camino más corto: hasta la primera vez que suena el último compás.
- Una conversión con errores puede tener compases que no cierran. El metrónomo sigue lo escrito, y ahí se va a notar raro. Esos compases ya se señalan para corregir.

## Está listo cuando

- [x] Las pruebas cubren 4/4, 3/4, 6/8, cambio de compás a mitad de obra y comienzo incompleto.
- [x] Diez vueltas seguidas mantienen el pulso, medido sobre el sonido grabado.
- [x] Cambiar velocidad, tono o volumen no corta la repetición.
- [x] Tocar un compás fuera del tramo saca la repetición y sigue desde ahí.

## Para decidir

- **¿Cuenta previa en cada vuelta o solo en la primera?** Recomiendo solo en la primera, con la opción de tenerla en todas.
- **¿Que acelere sola?** Por ejemplo, 4 más por vuelta hasta la velocidad real. Es barato una vez hecho lo demás. Lo dejaría para después de ver si se usa.
