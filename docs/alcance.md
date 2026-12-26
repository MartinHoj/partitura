# Alcance

## Tanda 1

1. **Prueba en la tablet**: dibujar una partitura completa y resaltar con el dedo con fluidez en la Lenovo Tab One. Si falla, se revisa la [ADR 0001](adr/0001-app-web-empaquetada-con-verovio.md).
2. **Biblioteca y lectura** (hecho): importar PDF y MusicXML, tamaño ajustable y paso de página tocando los bordes.
3. **Anotaciones** (hecho): resaltador, lápiz, texto, símbolos musicales, borrador y deshacer. Siguen a la música en la partitura digital y quedan fijas en el PDF.
4. **Transposición** (hecho): toda la obra o una sola parte, por semitonos, octavas o tonalidad, con aviso si una parte sola no se mueve por octavas. Ocultar partes.
5. **Ingreso, sincronización y copias** (hecho): cuenta de Google, solo correos autorizados, copia en línea entre dispositivos y copia de seguridad en un archivo.
6. **Conversión** (hecho, con Vercel y respaldo en Neon): PDF a partitura digital con notas, letra y acordes, y compases dudosos marcados.
7. **Corrección** (hecho): cambiar altura, duración, alteración, sílaba o acorde con el PDF original al lado.

## Tanda 2

1. **Audio** (hecho): escuchar la partitura digital con un piano grabado, desde cualquier compás, con velocidad y volumen por parte.
2. **Ocultar compases** (hecho): en la partitura digital, con una marca donde faltan.
3. **Pedal Bluetooth** (hecho): pasa la página en las dos versiones. Falta probarlo con un pedal real.
4. **Letra en escaneos y fotos** (hecho): también se pueden agregar fotos de las hojas como una obra.
5. **Compartir con el coro**: pasa a la Tanda 3.

## Tanda 3

Cada función tiene su [plan](planes/README.md).

1. **Abrir desde WhatsApp o el correo** (hecho): abrir y compartir archivos con Partitura, y reconocer los repetidos. Falta probarlo en la tablet con WhatsApp.
2. **Listas para ensayos y conciertos** (hecho): obras en orden, y se pasa de una a otra con un toque o con el pedal. La obra que sigue se prepara por adelantado.
3. **Repetir un tramo** (hecho): con metrónomo y un compás de cuenta previa.
4. **Dar la nota** (hecho): un botón hace sonar con qué nota entra su voz, o el acorde. Suma “Mi parte”, que se sincroniza con la obra.
5. **Recortar los márgenes del PDF** (hecho): la música ocupa el lugar del papel vacío, sin mover las anotaciones.
6. **Pasar de a media página** (hecho): arriba ya se ve la página siguiente y abajo sigue la actual, en PDF y en digital.
7. **Exportar a PDF** (hecho): con las anotaciones o sin ellas, para imprimir o mandar. El PDF original sale como imagen. Falta abrirlo en la tablet con Adobe y WhatsApp.
8. **Grabarse** (hecho): la voz sobre el acompañamiento, con el atraso del dispositivo medido y descontado. Falta probarlo en la tablet con auriculares.
9. **Compartir con el coro** (hecho): una obra o una lista en un archivo, sin nada personal, que al llegar no pisa lo propio. Para repartir la app falta firmarla con una clave propia y registrarla en Google ([detalle](planes/09-compartir-con-el-coro.md#para-que-el-coro-tenga-la-app)).
10. **Sugerir el tono** (hecho): se marca el registro una vez, y cada obra dice qué notas quedan afuera y en qué tono entraría mejor.
11. **Afinación** (hecho): un afinador para cualquier obra, y un resumen de los compases para repasar después de grabarse. Falta probarlo en la tablet con una voz real.

## Tanda 4

1. **Nombres de las voces** (hecho): Soprano, Tenor 1 o Bajo 2 en lugar de “Voz 1”. Los lee de la partitura o los deduce, y se pueden corregir. Falta probarlo con más partituras de coro reales.
2. **Partichella** (hecho): la partitura de una sola voz, para guardarla como otra obra, corregirla o imprimirla. Falta imprimir en papel desde la tablet.
3. **Buscar partituras libres** (hecho): 1.419 canciones de dominio público que se agregan con un toque, y la misma búsqueda en ChoralWiki e IMSLP.

## Fuera de alcance

- Editor completo de partituras: MuseScore ya lo resuelve gratis.
