# 7. Exportar el PDF con las anotaciones

**Hecho, con el PDF original como imagen.** Las dos versiones salen a 300 puntos por pulgada, sin bibliotecas nuevas. Falta decidir si se agrega `@cantoo/pdf-lib` para conservar la calidad del original. El archivo toma su nombre recién cuando está completo y nunca reemplaza a otro.

**Tamaño:** mediano · **Depende de:** nada · **Lo usa después:** el plan 9

## Qué cambia para el cantante

Un botón **Exportar** al editar la obra. Arma un PDF con todo lo que marcó, para imprimirlo o mandarlo.

- Exporta la versión que elija: el PDF original con sus marcas, o la partitura digital en su tono, con las partes y compases que tiene a la vista.
- Siempre sale con papel blanco y tinta negra, aunque la app esté en oscuro.
- Queda en Documentos › Partitura y se puede compartir en el momento, igual que la copia en un archivo.
- El PDF original no se modifica: se crea otro.

## Cómo está hoy

- `salida.ts` ya escribe archivos grandes y abre el panel para compartir.
- `fotos.ts` ya arma un PDF a partir de imágenes, sin bibliotecas.
- Las marcas del PDF se guardan como proporción de la hoja. Se pueden dibujar a cualquier tamaño.

## Cómo se hace

Las dos versiones necesitan caminos distintos:

| | PDF original | Partitura digital |
|---|---|---|
| Cómo | Se conserva el original y se dibujan las marcas encima | Se dibuja cada página A4 como imagen, a 300 puntos por pulgada |
| Calidad | La del original | Buena para imprimir |
| Biblioteca nueva | `@cantoo/pdf-lib` (MIT) | Ninguna |

1. **PDF original** (`exportar.ts`): el resaltador se mezcla con la hoja, para no tapar las notas. Los símbolos usan los mismos dibujos que ya tiene la app.
2. **Textos:** se incluye la letra en el archivo, para que se vea igual en cualquier lado.
3. **Digital:** arma las páginas fuera de la pantalla, con las marcas en su compás. El motor de partituras abre una sola obra por vez, así que al terminar se vuelve a abrir la que se estaba leyendo.
4. **Pantalla:** avance por página y opción de cancelar.

`pdf-lib`, la más conocida, no se actualiza desde 2022. `@cantoo/pdf-lib` es su continuación y tuvo cambios en septiembre de 2026. Se carga solo al exportar, para no hacer más lento el arranque.

## Cuidados

- Hay PDF con las páginas giradas o recortadas por dentro. Las marcas tienen que caer en el mismo lugar que en la app.
- Algunos PDF se abren sin clave pero no permiten cambios. Si no se puede agregar nada, se exporta como imágenes.
- Una obra larga se escribe de a una página, para no llenar la memoria de la tablet.

## Está listo cuando

- [x] El PDF exportado coincide con la pantalla, comparando las dos imágenes, con todos los tipos de marca.
- [x] Prueba con una página girada, un escaneo y uno armado con fotos.
- [x] Los acentos, la ñ y los símbolos salen bien.
- [x] Se abre en Chrome, en Android y en el visor de Mac.
- [ ] Se abre en Adobe y en la vista previa de WhatsApp. Se prueba en la tablet: el emulador no los tiene.
- [x] Exportar con la app en oscuro da papel blanco.

## Para decidir

- **¿Autorizás agregar `@cantoo/pdf-lib`?** Es gratuita y libre. Sin ella también se puede, pero el PDF original saldría como imagen: más pesado y con menos definición.
- **¿Incluir la opción sin anotaciones?** Recomiendo que sí. Sirve para mandar la partitura transpuesta y limpia.
