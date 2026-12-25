# 5. Recortar los márgenes del PDF

**Hecho.** Falta medir en la tablet cuánto tarda; con un procesador seis veces más lento, pasar de página tarda lo mismo que sin recorte.

**Tamaño:** chico a mediano · **Depende de:** nada · **Lo usa después:** el plan 6

## Qué cambia para el cantante

Un botón **Sin márgenes** en los PDF. La música ocupa el lugar que hoy se va en papel vacío. Las anotaciones quedan donde estaban.

## Cuánto se gana

Medido el 25 de diciembre de 2026 sobre el área de lectura de la tablet parada (601 × 841):

| PDF | Con la hoja entera a la vista | Usando todo el ancho |
|---|---|---|
| Partitura real de 9 páginas | entre 7 % y 26 %; en 6 de las 9, entre 11 % y 16 % | 26 % en 8 de las 9 |
| Partitura de 3 páginas, casi sin margen | 27 % en la primera, 1 % en las otras | 42 % y 1 % |
| Muestra generada, casi sin margen | 3 % | 3 % |

La mejora depende mucho del PDF y suele ser moderada. Para ver mucho más grande, ya se puede poner la tablet acostada: la hoja usa todo el ancho, cerca de un 67 % más.

## Cómo se hace

1. **Encontrar la música** (`pdf.ts`): dibujar cada página en chico y medir hasta dónde hay tinta. La app ya vuelve transparente el papel, también en un escaneo, así que la tinta es lo que queda.
2. **Ignorar lo que no es música:** motas sueltas y la sombra oscura del borde de un escaneo.
3. **Mostrar el recorte** (`LectorPdf.tsx`): la hoja completa se corre hacia afuera y se ve solo la parte con música.
4. **Botón y memoria** por obra, en este dispositivo.

Las anotaciones del PDF se guardan como una proporción de la hoja completa. Si la caja sigue midiendo la hoja entera, aunque sobresalga de la pantalla, no hay que convertir ninguna.

## Cuidados

- Una anotación hecha en el margen no puede quedar afuera: el recorte se agranda para incluirla.
- Cada página se recorta por separado. Así se gana más, pero el tamaño puede cambiar un poco entre una y otra.
- Si se gana menos del 3 %, no se recorta.
- Medir suma trabajo al abrir cada página. Se hace por adelantado, junto con la página siguiente.

## Está listo cuando

- [x] Una marca hecha sin recorte queda exactamente en el mismo lugar de la música con recorte, y al revés.
- [x] Un escaneo torcido o con borde negro no corta notas.
- [x] Las pruebas cubren página vacía, página sin margen y anotación en el margen.
- [ ] Pasar de página no se vuelve más lento en la tablet. Ya está medido con un procesador seis veces más lento.

## Para decidir

- **¿Hoja entera o todo el ancho?** Recomiendo la hoja entera, y que **A+** llegue a todo el ancho. Nadie quiere bajar a mitad de una página que antes entraba completa.
