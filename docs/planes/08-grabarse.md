# 8. Grabarse con el acompañamiento

**Hecho.** En el emulador, con un micrófono simulado de atraso conocido: voz y acompañamiento quedan a 6 milisegundos, igual al principio que después de diez minutos. Falta probarlo en la tablet con auriculares y un micrófono real.

**Tamaño:** grande · **Depende de:** los planes 3 (cuenta previa) y 4 ("Mi parte") · **Primero:** una prueba corta en la tablet

## Qué cambia para el cantante

En **Escuchar** toca **Grabar**. Suena la cuenta previa, canta con el acompañamiento, y al terminar se escucha.

- Necesita **auriculares con cable**. Sin ellos, el micrófono también graba el acompañamiento.
- Al escucharse, elige cuánto suena su voz y cuánto el acompañamiento.
- Las grabaciones quedan en una lista por obra, con fecha. Se pueden borrar y compartir.
- Las grabaciones no salen de la tablet, salvo que él las comparta.

Funciona con la partitura digital. En una obra que solo tiene PDF, graba sin acompañamiento.

## Cómo está hoy

- La app no pide el micrófono. Capacitor ya sabe pedir el permiso: falta declararlo en el manifiesto.
- En el emulador, el navegador interno informa que puede grabar en AAC (`.m4a`), que ocupa menos de 1 MB por minuto. Falta confirmarlo en la tablet.

## Primero, la prueba

El riesgo es la **demora**. Lo que se graba llega más tarde que lo que suena, y el atraso cambia según la tablet. Si no se corrige, la voz queda fuera de tiempo.

Prueba: tocar un golpe por el parlante, grabarlo con el micrófono y medir cuánto tarda, veinte veces.

- **Si varía menos de 20 milésimas de segundo**, se mide una vez y se corrige solo.
- **Si varía más**, hace falta grabar con código nativo de Android, y el plan crece.

## Cómo se hace

1. **Permiso** del micrófono, pedido recién al tocar **Grabar**. Si lo niega, se explica cómo darlo.
2. **`grabador.ts`:** graba sin los filtros para llamadas (eco, ruido, volumen automático), que deforman la voz cantada.
3. **Alinear:** guarda junto a la grabación en qué segundo de la obra empezó, la velocidad, el tono y el atraso medido. Un control permite correrla a mano.
4. **Guardar** en un almacén nuevo, aparte de las obras. No va a la copia en línea: ocuparía el lugar de las partituras.
5. **Escuchar:** la voz y el acompañamiento suenan juntos, desde cualquier compás.
6. **Compartir** la voz sola. Mezclarla con el acompañamiento en un archivo queda para una segunda etapa.

## Cuidados

- Los auriculares Bluetooth atrasan mucho el sonido, y al usar su micrófono baja la calidad. La app lo avisa y sugiere cable.
- Si entra una llamada o se sale de la app, la grabación se corta y se guarda lo que había.
- Si falta espacio, se avisa antes de empezar.
- Mientras graba, se ve siempre una señal roja.

## Está listo cuando

- [ ] En la tablet, voz y acompañamiento quedan juntos al escucharlos, a dos velocidades. En el emulador ya está medido, a 80 y a 140.
- [x] Diez minutos seguidos no se cortan ni se desfasan.
- [x] Negar el permiso, salir de la app y quedarse sin espacio no pierden nada de lo anterior.
- [ ] La grabación compartida se escucha en WhatsApp. El emulador no lo tiene; el archivo se abre en Mac.

## Para decidir

- **¿Hay auriculares con cable y entrada para conectarlos?** Conviene confirmarlo antes de empezar.
- **¿Incluir las grabaciones en la copia en un archivo?** Recomiendo que no: la harían muy pesada. Se comparten de a una.
